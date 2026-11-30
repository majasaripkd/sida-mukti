"use client";

import React from "react";
import { CheckCircle2, Clock, Ticket, Users } from "lucide-react";
import type { QueueOperationalStatCards } from "@/types/queue";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { OP_REVEAL_DELAY, revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";

interface PendaftaranStatCardsProps {
  statCards?: QueueOperationalStatCards;
  isLoading?: boolean;
}

export function PendaftaranStatCards({
  statCards,
  isLoading = false,
}: Readonly<PendaftaranStatCardsProps>) {
  if (isLoading) {
    return (
      <section
        aria-label="Memuat Statistik Operasional Antrean"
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
            <div className="h-8 w-16 rounded-md shimmer-soft" />
            <div className="h-4 w-28 rounded shimmer-soft" />
          </div>
        ))}
      </section>
    );
  }

  const antreanTerakhir = statCards?.antreanTerakhirDialokasikan;
  const totalPendaftaran = statCards?.totalPendaftaranHariIni ?? { total: 0, kluster2: 0, kluster3: 0 };
  const sisaAntrean = statCards?.sisaAntrean ?? { total: 0, kluster2: 0, kluster3: 0 };
  const antreanSelesai = statCards?.antreanSelesai ?? { total: 0, kluster2: 0, kluster3: 0 };

  return (
    <section
      aria-label="Stat Card Operasional Antrean"
      className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 md:gap-5"
    >
      {/* ─── 1. STAT CARD: ANTREAN TERAKHIR DIALOKASIKAN (§4.2) ─── */}
      <article
        id="stat-card-antrean-terakhir"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 0)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:border-primary/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-green-100 bg-green-50 text-green-600 mb-2.5"
        >
          <Ticket className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          Antrean Terakhir
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-antrean-terakhir"
            className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl text-center"
          >
            {antreanTerakhir?.nomorAntrean ?? "—"}
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-center">
            {antreanTerakhir?.nomorAntrean ? (
              <>
                <span className="inline-flex items-center rounded-md border border-green-200 bg-green-100/80 px-2 py-0.5 font-bold text-green-800">
                  Dialokasikan
                </span>
                <span>•</span>
                <span className="text-muted-foreground">
                  {antreanTerakhir.kluster2 ? `K2: ${antreanTerakhir.kluster2}` : ""}
                  {antreanTerakhir.kluster2 && antreanTerakhir.kluster3 ? " • " : ""}
                  {antreanTerakhir.kluster3 ? `K3: ${antreanTerakhir.kluster3}` : ""}
                </span>
              </>
            ) : (
              <span className="font-medium text-muted-foreground">Belum ada alokasi hari ini</span>
            )}
          </div>
        </div>
      </article>

      {/* ─── 2. STAT CARD: TOTAL PENDAFTARAN HARI INI (§4.2) ─── */}
      <article
        id="stat-card-total-pendaftaran"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 1)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:border-blue-400/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-blue-100 bg-blue-50 text-blue-600 mb-2.5"
        >
          <Users className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          Total Pendaftaran
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-total-pendaftaran"
            className="text-2xl font-extrabold tracking-tight text-foreground md:text-3xl text-center"
          >
            <CountUpNumber target={totalPendaftaran.total} duration={1000} />
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-muted-foreground text-center">
            {totalPendaftaran.total > 0 ? (
              <>
                <span className="inline-flex items-center rounded-md border border-blue-200 bg-blue-100/80 px-2 py-0.5 font-bold text-blue-800">
                  {totalPendaftaran.kluster2} K2
                </span>
                <span>•</span>
                <span className="inline-flex items-center rounded-md border border-indigo-200 bg-indigo-100/80 px-2 py-0.5 font-bold text-indigo-800">
                  {totalPendaftaran.kluster3} K3
                </span>
              </>
            ) : (
              <span className="font-medium text-muted-foreground">0 Warga terdaftar hari ini</span>
            )}
          </div>
        </div>
      </article>

      {/* ─── 3. STAT CARD: SISA ANTREAN (MENUNGGU) (§4.2) ─── */}
      <article
        id="stat-card-sisa-antrean"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 2)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:border-amber-400/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-amber-100 bg-amber-50 text-amber-600 mb-2.5"
        >
          <Clock className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          Sisa Antrean
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-sisa-antrean"
            className="text-2xl font-extrabold tracking-tight text-amber-700 md:text-3xl text-center"
          >
            <CountUpNumber target={sisaAntrean.total} duration={1000} />
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-center">
            <span className="inline-flex items-center rounded-md border border-amber-200 bg-amber-100/80 px-2 py-0.5 font-bold text-amber-800">
              Menunggu
            </span>
            {sisaAntrean.total > 0 && (
              <>
                <span>•</span>
                <span className="text-muted-foreground">
                  {sisaAntrean.kluster2} K2, {sisaAntrean.kluster3} K3
                </span>
              </>
            )}
          </div>
        </div>
      </article>

      {/* ─── 4. STAT CARD: ANTREAN SELESAI (§4.2) ─── */}
      <article
        id="stat-card-antrean-selesai"
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 3)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:border-green-400/40 hover:shadow-md flex flex-col items-center justify-center text-center"
      >
        <div
          aria-hidden="true"
          className="flex h-10 w-10 items-center justify-center rounded-lg border border-green-100 bg-green-50 text-green-600 dark:border-green-900/60 dark:bg-green-950/40 dark:text-green-400 mb-2.5"
        >
          <CheckCircle2 className="stroke-[1.75]" size={20} />
        </div>

        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground text-center">
          Antrean Selesai
        </span>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p
            id="value-antrean-selesai"
            className="text-2xl font-extrabold tracking-tight text-green-600 dark:text-green-400 md:text-3xl text-center"
          >
            <CountUpNumber target={antreanSelesai.total} duration={1000} />
          </p>

          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs font-medium text-center">
            <span className="inline-flex items-center rounded-md border border-green-200 bg-green-100/80 px-2 py-0.5 font-bold text-green-800 dark:border-green-800/60 dark:bg-green-950/60 dark:text-green-300">
              Selesai
            </span>
            {antreanSelesai.total > 0 && (
              <>
                <span>•</span>
                <span className="text-muted-foreground">
                  {antreanSelesai.kluster2} K2, {antreanSelesai.kluster3} K3
                </span>
              </>
            )}
          </div>
        </div>
      </article>
    </section>
  );
}
