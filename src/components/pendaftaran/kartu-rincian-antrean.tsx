"use client";

import React from "react";
import { ArrowRight, Clock, Megaphone, Stethoscope, Users } from "lucide-react";
import type { KlusterOperationalSummary, QueueCategorySnapshot } from "@/types/queue";
import { CountUpNumber } from "@/components/ui/count-up-number";
import { OP_REVEAL_DELAY, revealStyle, skeletonStaggerStyle } from "@/components/ui/stagger";

interface KartuRincianAntreanProps {
  categories?: QueueCategorySnapshot[];
  kluster2Operational?: KlusterOperationalSummary;
  kluster3Operational?: KlusterOperationalSummary;
  isLoading?: boolean;
}

export function KartuRincianAntrean({
  categories = [],
  kluster2Operational,
  kluster3Operational,
  isLoading = false,
}: Readonly<KartuRincianAntreanProps>) {
  if (isLoading) {
    return (
      <section aria-label="Memuat Kartu Rincian Antrean" aria-busy="true" className="space-y-4">
        <div style={skeletonStaggerStyle(0)} className="skeleton-stagger space-y-2">
          <div className="h-6 w-48 rounded shimmer-soft" />
          <div className="h-4 w-72 rounded shimmer-soft" />
        </div>
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {[0, 1].map((idx) => (
            <div
              key={idx}
              style={skeletonStaggerStyle(40 + idx * 45)}
              className="skeleton-stagger rounded-2xl border border-border bg-card p-5 md:p-6 shadow-sm space-y-5"
            >
              <div className="flex items-center gap-2 border-b border-border/60 pb-4">
                <div className="h-8 w-8 rounded-lg shimmer-soft" />
                <div className="h-5 w-36 rounded shimmer-soft" />
              </div>
              <div className="h-24 rounded-xl shimmer-soft" />
              <div className="grid grid-cols-2 gap-3">
                <div className="h-20 rounded-xl shimmer-soft" />
                <div className="h-20 rounded-xl shimmer-soft" />
              </div>
            </div>
          ))}
        </div>
      </section>
    );
  }
  const kluster2 = categories.find((c) => c.category === "KLUSTER_2");
  const kluster3 = categories.find((c) => c.category === "KLUSTER_3");

  const cards = [
    {
      id: "kartu-rincian-kluster-2",
      activeId: "active-queue-kluster-2",
      totalId: "total-queue-kluster-2",
      waitingId: "waiting-queue-kluster-2",
      title: "Meja Kluster 2",
      accentColor: "green",
      borderAccent: "border-green-200/80 hover:border-green-400/80",
      activeBg: "bg-green-50/70 border-green-200/60",
      activeText: "text-green-800",
      data: kluster2,
      nextQueueNumber: kluster2Operational?.pratinjauMenunggu?.nomorAntrean ?? null,
    },
    {
      id: "kartu-rincian-kluster-3",
      activeId: "active-queue-kluster-3",
      totalId: "total-queue-kluster-3",
      waitingId: "waiting-queue-kluster-3",
      title: "Meja Kluster 3",
      accentColor: "blue",
      borderAccent: "border-blue-200/80 hover:border-blue-400/80",
      activeBg: "bg-blue-50/70 border-blue-200/60",
      activeText: "text-blue-800",
      data: kluster3,
      nextQueueNumber: kluster3Operational?.pratinjauMenunggu?.nomorAntrean ?? null,
    },
  ];

  return (
    <section aria-labelledby="kartu-rincian-heading" className="space-y-4">
      <div
        style={revealStyle(OP_REVEAL_DELAY.controls)}
        className="op-reveal flex flex-wrap items-center justify-between gap-2"
      >
        <div>
          <h2
            id="kartu-rincian-heading"
            className="text-lg font-bold tracking-tight text-foreground md:text-xl"
          >
            Kartu Rincian Antrean
          </h2>
          <p className="text-xs text-muted-foreground md:text-sm">
            Informasi operasional antrean real-time berdasarkan Meja Kluster 2 dan Meja Kluster 3
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {cards.map((card, cardIdx) => {
          const activeFormatted = card.data?.formattedActiveQueueNumber ?? "—";
          const isCalling = Boolean(card.data?.formattedActiveQueueNumber);
          const totalQueue = card.data?.totalQueue ?? 0;
          const waitingQueue = card.data?.waitingQueue ?? 0;

          return (
            <article
              key={card.id}
              id={card.id}
              style={revealStyle(165 + cardIdx * 50)}
              className={`op-reveal relative overflow-hidden rounded-2xl border bg-card p-4 sm:p-5 md:p-6 shadow-sm transition-[box-shadow,border-color] duration-200 hover:shadow-md ${card.borderAccent}`}
            >
              {/* Header Kartu Kluster */}
              <div className="flex items-center gap-3 border-b border-border/60 pb-4">
                <div className="flex items-center gap-2">
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
                    <Stethoscope className="stroke-[1.75]" size={18} />
                  </span>
                  <h3 className="text-base font-bold tracking-tight text-foreground md:text-lg">
                    {card.title}
                  </h3>
                </div>
              </div>

              {/* Area Nomor Antrean yang Sedang Dipanggil (§5.2) */}
              <div className="mt-5">
                <div
                  className={`rounded-xl border p-4 transition-all duration-200 ${card.activeBg}`}
                >
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                      <Megaphone
                        className={`stroke-[1.75] ${isCalling ? card.activeText : "text-muted-foreground"}`}
                        size={15}
                      />
                      <span>Sedang Dipanggil</span>
                    </div>
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-bold ${isCalling
                        ? card.accentColor === "green"
                          ? "bg-green-600 text-white animate-pulse"
                          : "bg-blue-600 text-white animate-pulse"
                        : "bg-muted text-muted-foreground"
                        }`}
                    >
                      {isCalling ? "Aktif" : "Menunggu Panggilan"}
                    </span>
                  </div>

                  <div className="mt-2 flex items-baseline justify-between">
                    <p
                      id={card.activeId}
                      className={`text-3xl font-extrabold tracking-tight md:text-4xl ${card.activeText}`}
                    >
                      {activeFormatted}
                    </p>
                    <span className="text-xs font-medium text-muted-foreground">
                      {isCalling ? "Kader memanggil warga" : "Belum ada warga dipanggil"}
                    </span>
                  </div>
                </div>
              </div>

              {/* Metrik Total Antrean & Sisa Antrean Menunggu (§5.2) */}
              <div className="mt-5 grid grid-cols-2 gap-2.5 sm:gap-3">
                <div className="flex flex-col items-center justify-center rounded-xl border border-border/80 bg-background/80 p-3 text-center shadow-2xs sm:p-3.5">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
                    <Users className="shrink-0 stroke-[1.75]" size={14} />
                    <span className="whitespace-nowrap">Total Antrean</span>
                  </div>
                  <p
                    id={card.totalId}
                    className="mt-1.5 text-center text-xl font-bold tracking-tight text-foreground md:text-2xl"
                  >
                    <CountUpNumber target={totalQueue} duration={900} />
                  </p>
                  <p className="mt-0.5 text-center text-[10px] leading-tight text-muted-foreground sm:text-xs sm:leading-normal">
                    Terdaftar hari ini
                  </p>
                </div>

                <div className="flex flex-col items-center justify-center rounded-xl border border-border/80 bg-background/80 p-3 text-center shadow-2xs sm:p-3.5">
                  <div className="flex items-center justify-center gap-1.5 text-[11px] font-medium text-muted-foreground sm:text-xs">
                    <Clock className="shrink-0 stroke-[1.75]" size={14} />
                    <span className="whitespace-nowrap">Antrean Menunggu</span>
                  </div>
                  <p
                    id={card.waitingId}
                    className="mt-1.5 text-center text-xl font-bold tracking-tight text-amber-700 md:text-2xl"
                  >
                    <CountUpNumber target={waitingQueue} duration={900} />
                  </p>
                  <p className="mt-0.5 text-center text-[10px] leading-tight text-muted-foreground sm:text-xs sm:leading-normal">
                    {waitingQueue === 0 ? "Tidak ada antrean menunggu" : "Dalam antrean"}
                  </p>
                </div>
              </div>

              {/* Strip Ringkas Antrean Berikutnya (hanya nomor antrean & label non-sensitif) */}
              <div
                id={`next-queue-${card.accentColor === "green" ? "kluster-2" : "kluster-3"}`}
                className="mt-3 flex items-center justify-between gap-2 rounded-xl border border-dashed border-border/80 bg-muted/25 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <ArrowRight
                    className={`h-3.5 w-3.5 shrink-0 stroke-[2] ${card.nextQueueNumber ? card.activeText : "text-muted-foreground"}`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Antrean Berikutnya
                    </p>
                    <p className="text-[11px] text-muted-foreground truncate">
                      {card.nextQueueNumber ? "Giliran berikutnya menunggu dipanggil" : "Belum ada antrean menunggu"}
                    </p>
                  </div>
                </div>
                <span
                  className={`shrink-0 text-base font-extrabold tracking-tight tabular-nums sm:text-lg ${
                    card.nextQueueNumber ? card.activeText : "text-muted-foreground"
                  }`}
                >
                  {card.nextQueueNumber ?? "—"}
                </span>
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
