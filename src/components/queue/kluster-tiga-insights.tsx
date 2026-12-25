"use client";

import React from "react";
import { Accessibility, Brain, ClipboardCheck, HeartPulse } from "lucide-react";

import { revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";
import type { KlusterTigaInsights } from "@/types/queue";

function FormCoverageItem({
  label,
  value,
  denominator,
  helper,
}: Readonly<{
  label: string;
  value: number;
  denominator: number;
  helper: string;
}>) {
  const pct = denominator > 0 ? Math.min(100, Math.round((value / denominator) * 100)) : 0;

  return (
    <div className="rounded-lg border border-border/70 bg-muted/15 p-2.5 space-y-1.5">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-[11px] font-semibold text-foreground leading-tight">{label}</span>
        <span className="text-xs font-extrabold text-foreground tabular-nums">
          {value}
          <span className="font-normal text-muted-foreground">/{denominator}</span>
        </span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-blue-500 transition-all duration-300"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="text-[10px] text-muted-foreground">{helper}</p>
    </div>
  );
}

function RiskTile({
  label,
  value,
  detail,
  tone = "default",
}: Readonly<{
  label: string;
  value: number;
  detail?: string;
  tone?: "default" | "danger" | "warning";
}>) {
  const cls =
    tone === "danger" && value > 0
      ? "border-rose-200 bg-rose-50/60 text-rose-800 dark:border-rose-900/50 dark:bg-rose-950/30 dark:text-rose-200"
      : tone === "warning" && value > 0
        ? "border-amber-200 bg-amber-50/60 text-amber-800 dark:border-amber-900/50 dark:bg-amber-950/30 dark:text-amber-200"
        : "border-border/70 bg-background text-foreground";

  return (
    <div className={`rounded-lg border px-2.5 py-2 ${cls}`}>
      <p className="text-[11px] font-medium text-muted-foreground leading-snug">{label}</p>
      <div className="mt-1 flex items-baseline justify-between gap-1">
        <span className="text-lg font-extrabold tabular-nums leading-none">{value}</span>
        {detail ? <span className="text-[10px] text-muted-foreground truncate">{detail}</span> : null}
      </div>
    </div>
  );
}

export function KlusterTigaInsightsCard({
  insights,
  isLoading = false,
}: Readonly<{
  insights?: KlusterTigaInsights;
  isLoading?: boolean;
}>) {
  if (isLoading) {
    return (
      <article
        aria-label="Memuat ringkasan klinis Kluster 3"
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
        <div className="grid grid-cols-2 gap-2.5">
          {[0, 1, 2, 3].map((idx) => (
            <div key={idx} className="h-16 rounded-lg shimmer-soft" />
          ))}
        </div>
        <div className="h-24 rounded-xl shimmer-soft" />
        <div className="h-24 rounded-xl shimmer-soft" />
      </article>
    );
  }

  const cakupan = insights?.cakupanForm ?? {
    totalWargaHadir: 0,
    totalDewasaEligibleHadir: 0,
    totalLansiaEligibleHadir: 0,
    dewasaLansiaTerisi: 0,
    kesehatanJiwaTerisi: 0,
    skilasTerisi: 0,
    aksTerisi: 0,
  };

  const ptm = insights?.faktorRisikoPtm ?? {
    tekananDarahTinggi: 0,
    gulaDarahTinggi: 0,
    imtTidakNormal: 0,
    imtObesitas: 0,
    skorPumaLebihDari6: 0,
  };

  const lansia = insights?.fungsiLansia ?? {
    aksTotal: 0,
    aksMandiri: 0,
    aksRingan: 0,
    aksSedang: 0,
    aksBerat: 0,
    aksTotalKetergantungan: 0,
    aksWajibRujuk: 0,
    skilasTotal: 0,
    skilasAdaRisiko: 0,
    skilasLilaKurang21: 0,
    skilasGangguanDengar: 0,
  };

  const kj = insights?.kesehatanJiwa ?? {
    sudahSkriningHariIni: 0,
    perluTindakLanjut: 0,
    pikiranMengakhiriHidup: 0,
  };

  const hasAnyScreening =
    cakupan.dewasaLansiaTerisi +
      cakupan.kesehatanJiwaTerisi +
      cakupan.skilasTerisi +
      cakupan.aksTerisi >
    0;

  return (
    <article
      id="card-insights-k3"
      style={revealStyle(260)}
      className="op-reveal flex flex-col justify-between gap-4 rounded-2xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md h-full"
    >
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center gap-2.5 border-b border-border/60 pb-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-600 dark:bg-blue-950/60 dark:text-blue-400">
            <HeartPulse className="h-5 w-5 stroke-[1.75]" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold tracking-tight text-foreground">
              Ringkasan Klinis &amp; Cakupan K3
            </h2>
            <p className="text-xs text-muted-foreground">
              Cakupan 4 form, faktor risiko PTM, SKILAS/AKS Lansia, dan Kesehatan Jiwa
            </p>
          </div>
        </div>

        {/* 1. Cakupan 4 Form Kluster 3 */}
        <section aria-label="Cakupan 4 Form Kluster 3 Hari Ini" className="space-y-2.5">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <ClipboardCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
            <span>Cakupan 4 Form Kluster 3 (Hari Ini)</span>
          </h3>

          <div className="grid grid-cols-2 gap-2">
            <FormCoverageItem
              label="Form Dewasa/Lansia"
              value={cakupan.dewasaLansiaTerisi}
              denominator={cakupan.totalDewasaEligibleHadir || cakupan.totalWargaHadir}
              helper="Sasaran Dewasa & Lansia"
            />
            <FormCoverageItem
              label="Form Kesehatan Jiwa"
              value={cakupan.kesehatanJiwaTerisi}
              denominator={cakupan.totalDewasaEligibleHadir || cakupan.totalWargaHadir}
              helper="Skrining tahunan K3"
            />
            <FormCoverageItem
              label="Form SKILAS"
              value={cakupan.skilasTerisi}
              denominator={cakupan.totalLansiaEligibleHadir}
              helper="Khusus Lansia eligible"
            />
            <FormCoverageItem
              label="Form AKS"
              value={cakupan.aksTerisi}
              denominator={cakupan.totalLansiaEligibleHadir}
              helper="Khusus Lansia eligible"
            />
          </div>
        </section>

        {/* 2. Faktor Risiko PTM */}
        <section aria-label="Faktor Risiko PTM Hari Ini" className="space-y-2.5 border-t border-border/60 pt-3.5">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <HeartPulse className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" aria-hidden="true" />
            <span>Faktor Risiko PTM (Hari Ini)</span>
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <RiskTile label="Tekanan Darah Tinggi" value={ptm.tekananDarahTinggi} tone="danger" />
            <RiskTile label="Gula Darah Tinggi" value={ptm.gulaDarahTinggi} tone="danger" />
            <RiskTile
              label="IMT Tidak Normal"
              value={ptm.imtTidakNormal}
              detail={`Obesitas: ${ptm.imtObesitas}`}
              tone="warning"
            />
            <RiskTile
              label="Skor PUMA / PPOK > 6"
              value={ptm.skorPumaLebihDari6}
              detail="Wajib rujuk"
              tone="danger"
            />
          </div>
        </section>

        {/* 3. Fungsi & Kemandirian Lansia (AKS & SKILAS) */}
        <section aria-label="Fungsi dan Kemandirian Lansia" className="space-y-2.5 border-t border-border/60 pt-3.5">
          <h3 className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            <Accessibility className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" aria-hidden="true" />
            <span>Fungsi &amp; Kemandirian Lansia</span>
          </h3>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {/* AKS */}
            <div className="rounded-xl border border-border/70 bg-muted/15 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">Form AKS (Barthel)</span>
                <span className="text-[10px] font-semibold text-rose-700 dark:text-rose-300 tabular-nums">
                  Skor &lt; 20: {lansia.aksWajibRujuk}
                </span>
              </div>
              <div className="grid grid-cols-5 gap-1 text-center">
                {[
                  { label: "M", title: "Mandiri", val: lansia.aksMandiri },
                  { label: "R", title: "Ringan", val: lansia.aksRingan },
                  { label: "S", title: "Sedang", val: lansia.aksSedang },
                  { label: "B", title: "Berat", val: lansia.aksBerat },
                  { label: "T", title: "Total", val: lansia.aksTotalKetergantungan },
                ].map((tier) => (
                  <div
                    key={tier.label}
                    title={tier.title}
                    className="rounded-md border border-border/60 bg-background px-1 py-1.5"
                  >
                    <span className="block text-[10px] font-semibold text-muted-foreground">
                      {tier.label}
                    </span>
                    <span className="block text-sm font-extrabold text-foreground tabular-nums">
                      {tier.val}
                    </span>
                  </div>
                ))}
              </div>
              <p className="text-[10px] text-muted-foreground">
                M=Mandiri • R=Ringan • S=Sedang • B=Berat • T=Total ({lansia.aksTotal} dinilai)
              </p>
            </div>

            {/* SKILAS */}
            <div className="rounded-xl border border-border/70 bg-muted/15 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-foreground">Form SKILAS</span>
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {lansia.skilasTotal} dinilai
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Ada Risiko / Gejala</span>
                  <span className={`font-bold tabular-nums ${lansia.skilasAdaRisiko > 0 ? "text-rose-700 dark:text-rose-300" : "text-foreground"}`}>
                    {lansia.skilasAdaRisiko}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">LiLA &lt; 21 cm</span>
                  <span className="font-bold text-foreground tabular-nums">{lansia.skilasLilaKurang21}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Gangguan Tes Bisik</span>
                  <span className="font-bold text-foreground tabular-nums">{lansia.skilasGangguanDengar}</span>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* 4. Ringkasan Kesehatan Jiwa (SRQ) */}
        <section aria-label="Ringkasan Kesehatan Jiwa SRQ" className="rounded-xl border border-border/70 bg-muted/15 p-3">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex items-center gap-2">
              <Brain className="h-4 w-4 shrink-0 text-violet-600 dark:text-violet-400" aria-hidden="true" />
              <div>
                <h3 className="text-xs font-bold text-foreground">
                  Ringkasan Kesehatan Jiwa (SRQ)
                </h3>
                <p className="text-[10px] text-muted-foreground">
                  Tindak lanjut bila total jawaban Ya ≥ 6 atau Ya pada Q15
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-md border border-border bg-background px-2 py-0.5 font-semibold text-foreground tabular-nums">
                Skrining: {kj.sudahSkriningHariIni}
              </span>
              <span
                className={`rounded-md border px-2 py-0.5 font-semibold tabular-nums ${
                  kj.perluTindakLanjut > 0
                    ? "border-rose-200 bg-rose-100/80 text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300"
                    : "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300"
                }`}
              >
                Tindak Lanjut: {kj.perluTindakLanjut}
              </span>
            </div>
          </div>
          {kj.pikiranMengakhiriHidup > 0 && (
            <p className="mt-2 rounded-md border border-rose-200 bg-rose-50 px-2.5 py-1 text-[11px] font-semibold text-rose-800 dark:border-rose-900 dark:bg-rose-950/50 dark:text-rose-200">
              Perhatian: {kj.pikiranMengakhiriHidup} warga menjawab Ya pada pertanyaan Q15.
            </p>
          )}
        </section>
      </div>

      {!hasAnyScreening && (
        <p className="rounded-lg border border-dashed border-border bg-muted/15 px-3 py-2 text-center text-[11px] text-muted-foreground">
          Belum ada hasil skrining Kluster 3 tersimpan hari ini. Angka akan terisi otomatis setelah kader menyimpan form.
        </p>
      )}
    </article>
  );
}
