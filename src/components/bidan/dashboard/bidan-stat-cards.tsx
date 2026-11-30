'use client';

import { Users, CheckCircle2, HeartPulse, AlertTriangle } from 'lucide-react';
import type { BidanDashboardStatistik } from '@/server/bidan-dashboard';
import { CountUpNumber } from '@/components/ui/count-up-number';
import { OP_REVEAL_DELAY, revealStyle } from '@/components/ui/stagger';

interface BidanStatCardsProps {
  statistik: BidanDashboardStatistik;
}

const indonesianMonthFormatter = new Intl.DateTimeFormat('id-ID', {
  month: 'long',
  timeZone: 'Asia/Jakarta',
});

const indonesianYearFormatter = new Intl.DateTimeFormat('id-ID', {
  year: 'numeric',
  timeZone: 'Asia/Jakarta',
});

export function BidanStatCards({ statistik }: Readonly<BidanStatCardsProps>) {
  const { totalWarga, skriningWarga, wargaSehat, sasaranDirujuk } = statistik;

  const now = new Date();
  const namaBulan = indonesianMonthFormatter.format(now);
  const tahun = indonesianYearFormatter.format(now);

  return (
    <section
      aria-label="Statistik Utama Dashboard"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-5"
    >
      {/* ─── 1. STAT CARD: TOTAL WARGA (§3.1, §4, §16.1, & §17.2) ─── */}
      <article
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 0)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md hover:border-primary/30 flex flex-col items-center justify-center text-center"
      >
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-emerald-50 text-emerald-600 border border-emerald-100">
            <Users size={16} />
          </div>
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
            Total Warga
          </span>
        </div>

        <div className="mt-1.5 flex flex-col items-center text-center">
          <p className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground text-center">
            <CountUpNumber target={totalWarga.total} duration={1000} />
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5 text-xs text-muted-foreground font-medium text-center">
            {totalWarga.total > 0 ? (
              <>
                <span className="inline-flex items-center rounded-md bg-emerald-100/80 px-2 py-0.5 font-bold text-emerald-800">
                  {totalWarga.k2Percent}% K2
                </span>
                <span>•</span>
                <span className="inline-flex items-center rounded-md bg-blue-100/80 px-2 py-0.5 font-bold text-blue-800">
                  {totalWarga.k3Percent}% K3
                </span>
              </>
            ) : (
              /* Zero-State Persentase (§4 & §16.1): placeholder "0%" default */
              <span className="text-muted-foreground font-medium text-center">0% • Master Warga Aktif</span>
            )}
          </div>
        </div>
      </article>

      {/* ─── 2. STAT CARD: SKRINING WARGA (§3.2, §4, §15.1, §16.1, §16.2, & §17.2) ─── */}
      <article
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 1)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md hover:border-primary/30 flex flex-col items-center justify-center text-center"
      >
        <div className="flex items-center justify-center gap-2 mb-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border ${skriningWarga.semuaWargaTelahSkrining && totalWarga.total > 0
              ? 'bg-emerald-100 text-emerald-700 border-emerald-300'
              : 'bg-emerald-50 text-emerald-600 border-emerald-100'
              }`}
          >
            <CheckCircle2 size={16} />
          </div>
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
            Skrining Warga
          </span>
        </div>

        <div className="mt-1.5 flex flex-col items-center text-center">
          {/* Kondisi Seluruh Warga Telah Mengikuti Skrining (§3.2.5 & §16.2):
              Stat card tidak boleh ditampilkan sebagai kosong atau 0.
              Tampilkan outline icon checklist centang hijau daun segar dan tooltip "Semua warga telah melakukan skrining".
              Hanya diterapkan apabila Total Warga > 0. */}
          {skriningWarga.semuaWargaTelahSkrining && totalWarga.total > 0 ? (
            <div
              className="flex items-center justify-center gap-2.5 cursor-default group"
              title="Semua warga telah melakukan skrining"
              aria-label="Semua warga telah melakukan skrining"
            >
              <div className="flex items-center justify-center gap-2 text-emerald-600">
                <CheckCircle2 size={32} className="shrink-0 text-emerald-600 stroke-[2.5]" />
                <span className="text-2xl md:text-3xl font-extrabold tracking-tight text-emerald-700">
                  <CountUpNumber target={100} suffix="%" duration={1000} />
                </span>
              </div>
            </div>
          ) : (
            <p className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground text-center">
              {/* Zero-State Persentase (§4 & §16.1): default "0%" tanpa error pembagian */}
              <CountUpNumber target={skriningWarga.persentaseTelahSkrining} suffix="%" duration={1000} />
            </p>
          )}

          <div className="mt-2 space-y-1 text-xs flex flex-col items-center text-center">
            {skriningWarga.semuaWargaTelahSkrining && totalWarga.total > 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <span className="font-semibold text-emerald-800 bg-emerald-100/90 px-2 py-0.5 rounded-md border border-emerald-200 inline-flex items-center gap-1">
                  <CheckCircle2 size={13} className="inline text-emerald-700" />
                  Semua warga telah melakukan skrining
                </span>
                <span className="text-muted-foreground">• Tahun {tahun}</span>
              </div>
            ) : totalWarga.total > 0 ? (
              <>
                {/* §3.2.1: Menampilkan persentase warga yang telah dan belum skrining */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 font-medium">
                  <span className="inline-flex items-center rounded-md bg-emerald-100/80 px-1.5 py-0.5 font-bold text-emerald-800">
                    {skriningWarga.persentaseTelahSkrining}% Telah Skrining
                  </span>
                  <span>•</span>
                  <span className="inline-flex items-center rounded-md bg-amber-100/80 px-1.5 py-0.5 font-bold text-amber-800">
                    {skriningWarga.persentaseBelumSkrining}% Belum Skrining
                  </span>
                </div>
                <p className="text-muted-foreground text-center">
                  {skriningWarga.telahSkriningCount.toLocaleString('id-ID')} dari {totalWarga.total.toLocaleString('id-ID')} Warga • Tahun {tahun}
                </p>
              </>
            ) : (
              /* Zero-State Persentase (§4 & §16.1): placeholder "0%" default */
              <span className="text-muted-foreground font-medium text-center">0% • Tahun {tahun}</span>
            )}
          </div>
        </div>
      </article>

      {/* ─── 3. STAT CARD: WARGA SEHAT (§3.3, §4, §15.2, §16.1, & §17.2) ─── */}
      <article
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 2)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md hover:border-primary/30 flex flex-col items-center justify-center text-center"
      >
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-teal-50 text-teal-600 border border-teal-100">
            <HeartPulse size={16} />
          </div>
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
            Warga Sehat
          </span>
        </div>

        <div className="mt-1.5 flex flex-col items-center text-center">
          {/* Angka utama: Total Warga Sehat (§3.3.3) */}
          <p className="text-2xl md:text-3xl font-extrabold tracking-tight text-foreground text-center">
            <CountUpNumber target={wargaSehat.total} duration={1000} />
          </p>

          <div className="mt-2 flex flex-col items-center gap-1 text-xs">
            {wargaSehat.total > 0 ? (
              <>
                {/* Format pembagian persentase canonical (§3.3.3):
                    60% = K2, 40% = K3 */}
                <span className="inline-block w-fit rounded-md border border-teal-200/80 bg-teal-50/90 px-2 py-0.5 font-semibold text-teal-900 leading-tight text-center">
                  {wargaSehat.k2Percent}% = K2, {wargaSehat.k3Percent}% = K3
                </span>
                <p className="text-muted-foreground font-medium text-center">
                  Bulan {namaBulan}
                </p>
              </>
            ) : (
              /* Zero-State Persentase (§4 & §16.1): placeholder "0%" default */
              <span className="text-muted-foreground font-medium text-center">0% • Bulan {namaBulan}</span>
            )}
          </div>
        </div>
      </article>

      {/* ─── 4. STAT CARD: SASARAN DIRUJUK (§3.4, §14.3, §15.2, & §17.2) ─── */}
      <article
        style={revealStyle(OP_REVEAL_DELAY.statsBase + OP_REVEAL_DELAY.statsStep * 3)}
        className="op-reveal relative overflow-hidden rounded-xl border border-border/80 bg-card p-5 shadow-xs transition-[box-shadow,border-color] duration-200 hover:shadow-md hover:border-primary/30 flex flex-col items-center justify-center text-center"
      >
        <div className="flex items-center justify-center gap-2 mb-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-amber-50 text-amber-600 border border-amber-100">
            <AlertTriangle size={16} />
          </div>
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground whitespace-nowrap">
            Sasaran Dirujuk
          </span>
        </div>

        <div className="mt-1.5 flex flex-col items-center text-center">
          {/* Angka utama: Total Sasaran yang Wajib Dirujuk (§3.4.3) */}
          <p className="text-2xl md:text-3xl font-extrabold tracking-tight text-amber-700 text-center">
            <CountUpNumber target={sasaranDirujuk.total} duration={1000} />
          </p>
          <div className="mt-2 flex flex-col items-center gap-1 text-xs">
            <span className="inline-flex items-center rounded-md bg-amber-100/80 px-2 py-0.5 font-bold text-amber-800">
              Wajib Rujuk
            </span>
            <p className="text-muted-foreground font-medium text-center">
              Bulan {namaBulan}
            </p>
          </div>
        </div>
      </article>
    </section>
  );
}

