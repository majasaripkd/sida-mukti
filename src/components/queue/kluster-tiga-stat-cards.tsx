"use client";

import React from "react";
import { Activity, AlertCircle, Clock, Users } from "lucide-react";
import type { KlusterTigaStatCards as KlusterTigaStatCardsData } from "@/types/queue";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { OP_REVEAL_DELAY, revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";

interface KlusterTigaStatCardsProps {
  statCards?: KlusterTigaStatCardsData;
  isLoading?: boolean;
}

export function KlusterTigaStatCards({
  statCards,
  isLoading = false,
}: Readonly<KlusterTigaStatCardsProps>) {
  if (isLoading) {
    return (
      <section
        aria-label="Memuat Statistik Operasional Kluster 3"
        aria-busy="true"
        className="grid grid-cols-2 gap-4 lg:grid-cols-4 md:gap-5"
      >
        {[0, 1, 2, 3].map((idx) => (
          <div
            key={idx}
            style={skeletonStaggerStyle(idx * 40)}
            className="skeleton-stagger rounded-xl border border-border/80 bg-card p-5 shadow-xs flex flex-col items-center justify-center gap-2.5"
          >
            <div className="h-10 w-10 rounded-lg shimmer-soft" />
            <div className="h-3.5 w-24 rounded shimmer-soft" />
            <div className="h-8 w-14 rounded-md shimmer-soft" />
            <div className="h-4 w-28 rounded shimmer-soft" />
          </div>
        ))}
      </section>
    );
  }

  const totalAntrean = statCards?.totalAntrean ?? 0;
  const sisaAntrean = statCards?.sisaAntrean ?? 0;
  const wajibDirujuk = statCards?.wajibDirujuk ?? 0;
  const skriningTbcPositif = statCards?.skriningTbcPositif ?? 0;

  return (
    <section
      aria-label="Stat Card Operasional Kluster 3"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-5"
    >
      {/* ─── 1. STAT CARD: TOTAL ANTREAN K3 (§3.2 butir 1) ─── */}
      <article
        id="stat-card-k3-total-antrean"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 0)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:border-emerald-500/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-emerald-100 bg-emerald-50 text-emerald-600 dark:border-emerald-900/50 dark:bg-emerald-950 dark:text-emerald-400 mb-2.5"
        >
          <Users className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          Total Antrean
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-k3-total-antrean"
            className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl text-center"
          >
            <CountUpNumber target={totalAntrean} duration={1000} />
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-center">
            <span className="inline-flex items-center rounded-md border border-emerald-200 bg-emerald-100/80 px-2 py-0.5 font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300">
              Kluster 3
            </span>
            <span>•</span>
            <span className="text-muted-foreground">Hari Ini</span>
          </div>
        </div>
      </article>

      {/* ─── 2. STAT CARD: SISA ANTREAN K3 (§3.2 butir 2) ─── */}
      <article
        id="stat-card-k3-sisa-antrean"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 1)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:border-amber-500/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-100 bg-amber-50 text-amber-600 dark:border-amber-900/50 dark:bg-amber-950 dark:text-amber-400 mb-2.5"
        >
          <Clock className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          Sisa Antrean
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-k3-sisa-antrean"
            className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl text-center"
          >
            <CountUpNumber target={sisaAntrean} duration={1000} />
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-center">
            <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-100/80 px-2 py-0.5 font-bold text-amber-800 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300">
              Menunggu
            </span>
            <span>•</span>
            <span className="text-muted-foreground">Belum Dipanggil</span>
          </div>
        </div>
      </article>

      {/* ─── 3. STAT CARD: JUMLAH SASARAN WAJIB DIRUJUK K3 (§3.2 butir 3) ─── */}
      <article
        id="stat-card-k3-wajib-dirujuk"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 2)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:border-rose-500/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-rose-100 bg-rose-50 text-rose-600 dark:border-rose-900/50 dark:bg-rose-950 dark:text-rose-400 mb-2.5"
        >
          <AlertCircle className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          Wajib Rujuk
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-k3-wajib-dirujuk"
            className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl text-center"
          >
            <CountUpNumber target={wajibDirujuk} duration={1000} />
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-center">
            <span className="inline-flex items-center rounded-md border border-rose-200 bg-rose-100/80 px-2 py-0.5 font-bold text-rose-800 dark:border-rose-800 dark:bg-rose-950 dark:text-rose-300">
              Rujukan
            </span>
            <span>•</span>
            <span className="text-muted-foreground">Perlu Tindak Lanjut</span>
          </div>
        </div>
      </article>

      {/* ─── 4. STAT CARD: SKRINING TBC POSITIF K3 (§3.2 butir 4) ─── */}
      <article
        id="stat-card-k3-tbc-positif"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 3)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-300 ease-in-out hover:border-blue-500/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600 dark:border-blue-900/50 dark:bg-blue-950 dark:text-blue-400 mb-2.5"
        >
          <Activity className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          TBC Positif
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-k3-tbc-positif"
            className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl text-center"
          >
            <CountUpNumber target={skriningTbcPositif} duration={1000} />
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-center">
            <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-100/80 px-2 py-0.5 font-bold text-blue-800 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300">
              Risiko TBC
            </span>
            <span>•</span>
            <span className="text-muted-foreground">Terdeteksi</span>
          </div>
        </div>
      </article>
    </section>
  );
}
