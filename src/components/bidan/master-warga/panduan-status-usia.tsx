"use client";

import React, { useMemo, useState } from "react";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  FileText,
  Info,
  Lightbulb,
  ListChecks,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  formatRentangUsia,
  type AmbangUsiaTurunan,
  type AturanStatusUsiaItem,
  type KodeStatusUsia,
} from "@/lib/status-usia-config";

/**
 * Palet tenang 3 keluarga warna untuk Garis Waktu Rentang Usia:
 * - K2 Bulan (Bayi, Balita, Apras): gradasi sky/teal
 * - K2 Tahun (Anak, Remaja): hijau/emerald lembut
 * - K3 Tahun (Dewasa, Lansia): slate gelap/abu-biru
 */
const TIMELINE_SEGMENT_STYLE: Record<
  KodeStatusUsia,
  {
    barBg: string;
    dotBg: string;
  }
> = {
  Bayi: {
    barBg: "bg-sky-600",
    dotBg: "bg-sky-600",
  },
  Balita: {
    barBg: "bg-teal-600",
    dotBg: "bg-teal-600",
  },
  Apras: {
    barBg: "bg-teal-800",
    dotBg: "bg-teal-800",
  },
  Anak: {
    barBg: "bg-emerald-600",
    dotBg: "bg-emerald-600",
  },
  Remaja: {
    barBg: "bg-emerald-800",
    dotBg: "bg-emerald-800",
  },
  Dewasa: {
    barBg: "bg-slate-600",
    dotBg: "bg-slate-600",
  },
  Lansia: {
    barBg: "bg-slate-800",
    dotBg: "bg-slate-800",
  },
};

type BabKey = "bab1" | "bab2" | "bab3" | "bab4" | "bab5";

interface SubAccordionProps {
  id: string;
  title: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
  isOpen: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

function SubAccordion({
  id,
  title,
  subtitle,
  icon: Icon,
  isOpen,
  onToggle,
  children,
}: SubAccordionProps) {
  const contentId = `${id}-content`;
  return (
    <div className="rounded-xl border border-border/80 bg-card overflow-hidden shadow-2xs">
      <button
        type="button"
        id={`${id}-toggle`}
        aria-expanded={isOpen}
        aria-controls={contentId}
        onClick={onToggle}
        className="w-full flex items-center justify-between gap-3 px-3.5 py-3 text-left hover:bg-muted/40 transition-colors select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-border/70 bg-muted/40 text-slate-600 mt-0.5">
            <Icon className="h-3.5 w-3.5" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-xs font-semibold text-foreground leading-snug break-words">
              {title}
            </p>
            <p className="text-[11px] text-muted-foreground leading-snug break-words">
              {subtitle}
            </p>
          </div>
        </div>
        <ChevronDown
          className={cn(
            "h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200 ease-in-out",
            isOpen && "rotate-180",
          )}
          aria-hidden="true"
        />
      </button>

      {isOpen && (
        <div
          id={contentId}
          className="border-t border-border/60 bg-background/70 px-3.5 py-3.5 text-[11px] leading-relaxed text-muted-foreground space-y-3 animate-in fade-in duration-200"
        >
          {children}
        </div>
      )}
    </div>
  );
}

export interface PanduanStatusUsiaProps {
  draftRules: readonly AturanStatusUsiaItem[];
  ambangDraft: AmbangUsiaTurunan;
  isValid: boolean;
  defaultOpen?: boolean;
  className?: string;
}

export function PanduanStatusUsia({
  draftRules,
  ambangDraft,
  isValid,
  defaultOpen = false,
  className,
}: PanduanStatusUsiaProps) {
  const [isOpen, setIsOpen] = useState<boolean>(defaultOpen);
  const [openChapters, setOpenChapters] = useState<Record<BabKey, boolean>>({
    bab1: false,
    bab2: false,
    bab3: false,
    bab4: false,
    bab5: false,
  });

  const toggleChapter = (key: BabKey) => {
    setOpenChapters((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
  };

  // Proporsi segmen pada Garis Waktu Rentang Usia (total 100%, mengikuti draft aktif).
  const timelineSegments = useMemo(() => {
    const bayi = draftRules.find((r) => r.kode === "Bayi");
    const balita = draftRules.find((r) => r.kode === "Balita");
    const apras = draftRules.find((r) => r.kode === "Apras");
    const anak = draftRules.find((r) => r.kode === "Anak");
    const remaja = draftRules.find((r) => r.kode === "Remaja");
    const dewasa = draftRules.find((r) => r.kode === "Dewasa");

    const bayiLen = bayi
      ? Math.max(1, (bayi.batas_atas ?? 11) - bayi.batas_bawah + 1)
      : 12;
    const balitaLen = balita
      ? Math.max(1, (balita.batas_atas ?? 59) - balita.batas_bawah + 1)
      : 48;
    const aprasLen = apras
      ? Math.max(1, (apras.batas_atas ?? 71) - apras.batas_bawah + 1)
      : 12;
    const spanBulan = Math.max(1, bayiLen + balitaLen + aprasLen);

    const anakLen = anak
      ? Math.max(1, (anak.batas_atas ?? 9) - anak.batas_bawah + 1)
      : 4;
    const remajaLen = remaja
      ? Math.max(1, (remaja.batas_atas ?? 17) - remaja.batas_bawah + 1)
      : 8;
    const spanAnakRemaja = Math.max(1, anakLen + remajaLen);

    const dewasaLen = dewasa
      ? Math.max(1, (dewasa.batas_atas ?? 59) - dewasa.batas_bawah + 1)
      : 42;
    const totalTahunShown = Math.max(1, spanAnakRemaja + dewasaLen);

    const k2BulanWeight = 36;
    const tahunPoolWeight = 49;
    const k2TahunWeight = Math.max(
      14,
      Math.min(34, (spanAnakRemaja / totalTahunShown) * tahunPoolWeight),
    );
    const dewasaWeight = Math.max(15, tahunPoolWeight - k2TahunWeight);
    const lansiaWeight = 15;

    return [
      { kode: "Bayi" as KodeStatusUsia, widthPct: (bayiLen / spanBulan) * k2BulanWeight },
      { kode: "Balita" as KodeStatusUsia, widthPct: (balitaLen / spanBulan) * k2BulanWeight },
      { kode: "Apras" as KodeStatusUsia, widthPct: (aprasLen / spanBulan) * k2BulanWeight },
      { kode: "Anak" as KodeStatusUsia, widthPct: (anakLen / spanAnakRemaja) * k2TahunWeight },
      { kode: "Remaja" as KodeStatusUsia, widthPct: (remajaLen / spanAnakRemaja) * k2TahunWeight },
      { kode: "Dewasa" as KodeStatusUsia, widthPct: dewasaWeight },
      { kode: "Lansia" as KodeStatusUsia, widthPct: lansiaWeight },
    ];
  }, [draftRules]);

  return (
    <div
      className={cn(
        "rounded-2xl border border-border bg-muted/20 overflow-hidden shadow-2xs transition-all",
        className,
      )}
    >
      {/* ── Header Accordion Panduan ── */}
      <button
        type="button"
        id="btn-toggle-panduan-status-usia"
        aria-expanded={isOpen}
        aria-controls="panduan-status-usia-content"
        onClick={() => setIsOpen((prev) => !prev)}
        className="w-full flex items-center justify-between gap-3 px-4 py-3.5 text-left hover:bg-muted/40 transition-colors select-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-inset"
      >
        <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background text-primary">
            <BookOpen className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <p className="text-sm font-semibold text-foreground leading-snug break-words">
              Panduan Halaman Aturan Status Usia
            </p>
            <p className="text-[11px] text-muted-foreground leading-snug break-words">
              Garis waktu rentang usia, cara penggunaan, dan dampak perubahan
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <span className="rounded-full border border-border bg-background px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground whitespace-nowrap">
            {isOpen ? "Tutup Panduan" : "Buka Panduan"}
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 text-muted-foreground shrink-0 transition-transform duration-200 ease-in-out",
              isOpen && "rotate-180",
            )}
            aria-hidden="true"
          />
        </div>
      </button>

      {/* ── Isi Panduan (Default Tertutup) ── */}
      {isOpen && (
        <div
          id="panduan-status-usia-content"
          className="border-t border-border/60 bg-background/60 p-3.5 sm:p-4 space-y-4 text-xs animate-in fade-in duration-200"
        >
          {/* Ringkasan Pembuka */}
          <p className="text-[11.5px] leading-relaxed text-muted-foreground">
            Halaman ini digunakan untuk mengatur rentang usia{" "}
            <strong className="font-semibold text-foreground">
              7 kategori sasaran berbasis usia
            </strong>{" "}
            secara dinamis dan berantai.
          </p>

          {/* ── Visualisasi Garis Waktu Rentang Usia (Live) ── */}
          <section className="rounded-xl border border-border/80 bg-card p-3.5 sm:p-4 shadow-2xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-semibold text-foreground leading-snug">
                  Garis Waktu Rentang Usia (0 bln → ≥ {ambangDraft.lansiaMinTahun} thn)
                </h2>
                <p className="text-[11px] text-muted-foreground leading-snug">
                  Proporsi otomatis bergeser mengikuti perubahan batas atas Anda.
                </p>
              </div>
              {isValid ? (
                <span className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-700 shrink-0">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Kontinu (tanpa celah / tumpang tindih)</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-full border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-medium text-red-700 shrink-0">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Rentang belum valid</span>
                </span>
              )}
            </div>

            <div
              className="flex h-8 w-full overflow-hidden rounded-xl border border-slate-200 bg-slate-100"
              role="img"
              aria-label="Visualisasi garis waktu rentang usia 7 sasaran"
            >
              {timelineSegments.map((seg) => {
                const rule = draftRules.find((r) => r.kode === seg.kode);
                if (!rule) return null;
                const visual = TIMELINE_SEGMENT_STYLE[seg.kode];
                const rangeText = formatRentangUsia(rule, "short");

                // Tampilkan nama hanya bila segmen cukup lebar agar tidak pernah terpotong menjadi "..."
                const labelVisibilityClass =
                  seg.widthPct >= 14
                    ? "hidden sm:inline"
                    : seg.widthPct >= 9
                      ? "hidden lg:inline"
                      : seg.widthPct >= 6 && rule.nama.length <= 5
                        ? "hidden xl:inline"
                        : "hidden";

                return (
                  <div
                    key={seg.kode}
                    style={{ width: `${seg.widthPct}%` }}
                    title={`${rule.nama}: ${formatRentangUsia(rule, "long")}`}
                    className={cn(
                      "relative flex items-center justify-center px-1 text-[10px] font-semibold text-white transition-all duration-300 ease-in-out border-r border-white/40 last:border-r-0 overflow-hidden whitespace-nowrap",
                      visual.barBg,
                    )}
                  >
                    <span className={labelVisibilityClass}>{rule.nama}</span>
                    <span className="sr-only">
                      {rule.nama} {rangeText}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Legenda lengkap selalu tampil utuh di bawah batang */}
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-0.5">
              {draftRules.map((rule) => {
                const visual = TIMELINE_SEGMENT_STYLE[rule.kode];
                return (
                  <div
                    key={rule.kode}
                    className="inline-flex items-center gap-1.5 text-[11px] text-slate-700"
                  >
                    <span
                      className={cn("h-2.5 w-2.5 rounded-full shrink-0", visual.dotBg)}
                      aria-hidden="true"
                    />
                    <span className="font-semibold text-slate-800">{rule.nama}:</span>
                    <span className="tabular-nums text-slate-500">
                      {formatRentangUsia(rule, "short")}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* 3 Ambang Otomatis (Netral) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-border/60">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px]">
                <span className="text-slate-600 font-medium">Status Medis (P)</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  {ambangDraft.statusMedisMinTahun}–{ambangDraft.statusMedisMaxTahun} thn
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px]">
                <span className="text-slate-600 font-medium">Form Kesehatan Jiwa</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  ≥ {ambangDraft.dewasaMinTahun} thn
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50/70 px-3 py-2 text-[11px]">
                <span className="text-slate-600 font-medium">SKILAS &amp; AKS</span>
                <span className="font-semibold text-slate-900 tabular-nums">
                  ≥ {ambangDraft.lansiaMinTahun} thn
                </span>
              </div>
            </div>
          </section>

          {/* ── Dua Ringkasan Inti (Eks Kartu Terpisah) ── */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
            <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-card p-3.5 text-xs text-muted-foreground shadow-2xs">
              <Info className="h-4 w-4 shrink-0 text-slate-600 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold text-foreground">
                  Mode Edit Berantai Tahap 2 (Intra-Form &amp; Lintas-Form)
                </p>
                <p>
                  Seluruh batas transisi kini dapat diubah, termasuk batas kritis{" "}
                  <strong className="font-semibold text-foreground">Apras ↔ Anak</strong>{" "}
                  (wajib kelipatan 12 bulan dikurangi 1, mis. 59/71/83 bln),{" "}
                  <strong className="font-semibold text-foreground">Remaja ↔ Dewasa</strong>, dan{" "}
                  <strong className="font-semibold text-foreground">Dewasa ↔ Lansia</strong>.
                  Perubahan lintas-form memerlukan konfirmasi ganda.
                </p>
              </div>
            </div>

            <div className="flex items-start gap-2.5 rounded-xl border border-border/80 bg-card p-3.5 text-xs text-muted-foreground shadow-2xs">
              <ShieldCheck className="h-4 w-4 shrink-0 text-slate-600 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 leading-relaxed">
                <p className="font-semibold text-foreground">
                  Ambang Otomatis &amp; Arsip Bulan Lampau Aman
                </p>
                <p>
                  Batas bawah Status Medis terkunci minimal{" "}
                  <strong className="font-semibold text-foreground">10 tahun</strong> (atau ikut
                  batas bawah Remaja bila lebih tinggi); batas atas mengikuti{" "}
                  <strong className="font-semibold text-foreground">
                    &lt; {ambangDraft.lansiaMinTahun} tahun
                  </strong>
                  . Arsip laporan bulan lampau tetap tidak berubah.
                </p>
              </div>
            </div>
          </div>

          {/* ── Sub-Accordion Bab 1 s.d. Bab 5 ── */}
          <div className="space-y-2.5">
            {/* Bab 1 */}
            <SubAccordion
              id="panduan-bab-1"
              title="Bab 1. Komponen Halaman Status Usia"
              subtitle="Penjelasan bagian 1.1 s.d. 1.8 mulai dari sinkronisasi hingga pop-up konfirmasi."
              icon={FileText}
              isOpen={openChapters.bab1}
              onToggle={() => toggleChapter("bab1")}
            >
              <div className="space-y-3">
                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.1 Sinkronisasi Otomatis (Navbar Atas)
                  </p>
                  <p>
                    Menampilkan status koneksi, waktu sinkronisasi terakhir (WIB), dan status kunci
                    antrean aktif. Halaman memperbarui data secara otomatis setiap{" "}
                    <strong className="font-semibold text-foreground">20 detik</strong> saat tab
                    browser sedang aktif (berhenti sementara saat offline), tidak menimpa draf yang
                    sedang Anda ubah, dan menyediakan tombol muat ulang manual.
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.2 Dropdown Filter Kelompok Sasaran (di Header Editor)
                  </p>
                  <p>
                    Terletak di sisi kanan atas kartu{" "}
                    <strong className="font-semibold text-foreground">
                      Editor Rentang Usia Berantai
                    </strong>{" "}
                    dengan label{" "}
                    <strong className="font-semibold text-foreground">
                      Kelompok Sasaran
                    </strong>
                    . Pilihan filter terdiri dari:{" "}
                    <strong className="font-semibold text-foreground">Semua (7)</strong>,{" "}
                    <strong className="font-semibold text-foreground">
                      Bulan — K2 (Bayi, Balita, Apras)
                    </strong>
                    ,{" "}
                    <strong className="font-semibold text-foreground">
                      Tahun — K2 (Anak, Remaja)
                    </strong>
                    , dan{" "}
                    <strong className="font-semibold text-foreground">
                      Tahun — K3 (Dewasa, Lansia)
                    </strong>
                    . Filter ini hanya menyaring baris tampilan di editor (tidak mengubah garis
                    waktu, pratinjau dampak, maupun riwayat); aturan yang disimpan tetap berlaku
                    global.
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.3 Banner Status &amp; Peringatan (tampil di luar panduan sesuai kondisi)
                  </p>
                  <ul className="list-disc list-outside pl-4 space-y-1">
                    <li>
                      <strong className="font-semibold text-foreground">
                        Banner Kunci Antrean Aktif:
                      </strong>{" "}
                      muncul jika masih ada antrean hari ini (WIB) selain status{" "}
                      <em>Selesai</em> (<em>Menunggu</em>, <em>Dipanggil</em>,{" "}
                      <em>Sedang Diperiksa</em>, <em>Dilewati</em>). Saat aktif, kolom edit, tombol
                      default, dan tombol simpan dinonaktifkan sementara.
                    </li>
                    <li>
                      <strong className="font-semibold text-foreground">Banner Feedback:</strong>{" "}
                      menampilkan hasil penyimpanan berhasil (beserta jumlah warga terdampak dan
                      snapshot bulan berjalan yang disinkronkan) atau pesan gagal jika terjadi
                      kendala.
                    </li>
                    <li>
                      <strong className="font-semibold text-foreground">
                        Banner Fallback Default:
                      </strong>{" "}
                      muncul apabila tabel konfigurasi belum berisi lengkap 7 baris valid, sebagai
                      penanda bahwa sistem sementara memakai aturan standar bawaan Posyandu ILP.
                    </li>
                  </ul>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.4 Kartu Panduan &amp; Garis Waktu Rentang Usia (di dalam panduan ini)
                  </p>
                  <p>
                    Memuat dua ringkasan aturan (<em>Mode Edit Berantai Tahap 2</em> dan{" "}
                    <em>Ambang Otomatis &amp; Arsip Bulan Lampau Aman</em>), batang proporsional{" "}
                    <em>live</em> 0 bln → ≥ X thn beserta indikator validitas dan legenda lengkap,
                    serta 3 ambang otomatis (<em>Status Medis (P)</em>,{" "}
                    <em>Form Kesehatan Jiwa</em>, dan <em>SKILAS &amp; AKS</em>). Versi ringkas{" "}
                    <strong className="font-semibold text-foreground">1 baris (live)</strong> tetap
                    tampil di header editor agar mudah dipantau saat mengedit.
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.5 Editor Rentang Usia Berantai
                  </p>
                  <ul className="list-disc list-outside pl-4 space-y-1">
                    <li>
                      Daftar 7 kategori berurutan lengkap dengan label satuan dan info kluster/form,
                      serta penanda peringatan{" "}
                      <strong className="font-semibold text-foreground">Lintas-Form</strong> pada 3
                      batas kritis (<em>Apras</em>, <em>Remaja</em>, dan <em>Dewasa</em>).
                    </li>
                    <li>
                      Kolom <strong className="font-semibold text-foreground">Batas Bawah</strong>{" "}
                      bersifat otomatis (read-only) mengikuti batas atas kategori sebelumnya.
                    </li>
                    <li>
                      Kolom <strong className="font-semibold text-foreground">Batas Atas</strong>{" "}
                      dilengkapi tombol <strong>−</strong>/<strong>+</strong> dan kolom angka yang
                      boleh dikosongkan sementara saat mengetik ulang (jika ditinggal kosong, nilai
                      otomatis kembali ke nilai valid terakhir). Khusus{" "}
                      <strong className="font-semibold text-foreground">Apras</strong>, tombol
                      melompat <strong>±12 bulan</strong> dan nilainya wajib kelipatan 12 bulan
                      dikurangi 1 (mis. 59, 71, 83, 95, 107, 119). Pada posisi default (Balita
                      12–59 bln), pilihan awal Apras mulai <strong>71 bln</strong> dan baru dapat
                      diturunkan ke <strong>59 bln</strong> setelah batas atas Balita diturunkan
                      terlebih dahulu. Untuk kategori non-Apras, nilai di luar rentang otomatis
                      dibatasi (<em>clamp</em>) ke batas aman saat keluar dari kolom. Khusus{" "}
                      <strong className="font-semibold text-foreground">Lansia</strong> bersifat
                      terbuka (≥ X tahun).
                    </li>
                    <li>
                      Kolom{" "}
                      <strong className="font-semibold text-foreground">
                        Warga Aktif (Sekarang → Estimasi)
                      </strong>{" "}
                      beserta lencana selisih (<code>+N</code>, <code>-N</code>, <code>0</code>).
                    </li>
                    <li>
                      Baris read-only{" "}
                      <strong className="font-semibold text-foreground">
                        Status Medis (Dikecualikan)
                      </strong>{" "}
                      tampil khusus pada pilihan filter <em>Semua (7)</em>, diikuti kotak peringatan
                      validasi/lintas-form/kunci serta 3 tombol aksi:{" "}
                      <em>Reset Draft</em>, <em>Kembalikan ke Default Posyandu ILP</em>, dan{" "}
                      <em>Simpan Perubahan</em>.
                    </li>
                  </ul>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.6 Panel Pratinjau Dampak Perubahan
                  </p>
                  <p>
                    Menyimulasikan dampak sebelum perubahan disimpan dengan{" "}
                    <strong className="font-semibold text-foreground">3 filter opsional</strong>:{" "}
                    <strong className="font-semibold text-foreground">Domisili</strong>,{" "}
                    <strong className="font-semibold text-foreground">Wilayah RW</strong>, dan{" "}
                    <strong className="font-semibold text-foreground">Wilayah RT</strong>{" "}
                    (berjenjang mengikuti RW; aturan tersimpan tetap berlaku global).
                  </p>
                  <ul className="list-disc list-outside pl-4 space-y-1">
                    <li>
                      Memuat 3 kartu ringkasan:{" "}
                      <em>Total Warga Aktif (Sesuai Filter)</em>,{" "}
                      <em>Warga Berpindah Kategori</em>, dan{" "}
                      <em>Status Medis Dikecualikan</em>.
                    </li>
                    <li>
                      <em>Ringkasan Perpindahan Warga</em>: bila ada ibu ber-
                      <code>status_medis</code> aktif yang keluar atau masuk rentang kelayakan, ia
                      tetap dihitung di KPI <em>Warga Berpindah Kategori</em> serta angka{" "}
                      <em>Saat Ini</em>/<em>Estimasi</em>, tetapi tidak tampil sebagai lencana
                      perpindahan kategori usia biasa sehingga total angka pada lencana bisa lebih
                      kecil dari KPI.
                    </li>
                    <li>
                      Panel <em>Dampak Lintas-Form &amp; Kelayakan Layanan</em> menampilkan{" "}
                      <em>Pindah Kluster K2 ↔ K3</em>, <em>Status Medis</em>,{" "}
                      <em>Form Kesehatan Jiwa</em>, <em>Form SKILAS &amp; AKS</em>, serta
                      peringatan merah apabila ada ibu berstatus aktif yang keluar dari rentang.
                    </li>
                    <li>
                      <em>Tabel Ringkas Delta 7 Kategori</em> membandingkan rentang aktif, rentang
                      draf, jumlah saat ini, estimasi, dan delta per kategori.
                    </li>
                  </ul>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.7 Riwayat Perubahan Aturan
                  </p>
                  <p>
                    Menampilkan hingga{" "}
                    <strong className="font-semibold text-foreground">
                      20 catatan perubahan terbaru
                    </strong>{" "}
                    secara kronologis (ringkasan nilai lama → baru dengan penanda{" "}
                    <code>[Lintas-Form]</code> bila relevan, waktu WIB, nama aktor, modul pengubah,
                    dan jumlah warga terdampak), atau pesan{" "}
                    <em>&ldquo;Belum ada riwayat perubahan aturan&rdquo;</em> jika belum pernah ada
                    perubahan yang disimpan.
                  </p>
                </div>

                <div className="space-y-1">
                  <p className="font-semibold text-foreground">
                    1.8 Pop-up Konfirmasi Penyimpanan (1 atau 2 Langkah)
                  </p>
                  <ul className="list-disc list-outside pl-4 space-y-1">
                    <li>
                      <strong className="font-semibold text-foreground">Langkah 1:</strong>{" "}
                      menampilkan ringkasan kategori yang berubah (Sebelumnya → Menjadi), penanda{" "}
                      <em>Lintas-Form</em>, dan catatan sinkronisasi snapshot bulan berjalan. Untuk
                      perubahan intra-form, penyimpanan langsung dilakukan melalui tombol{" "}
                      <em>Ya, Simpan Perubahan</em>. Jendela ini tidak memiliki tombol silang (X)
                      dan tidak tertutup saat klik luar atau menekan Esc — keluar hanya melalui
                      tombol <em>Batal</em>.
                    </li>
                    <li>
                      <strong className="font-semibold text-foreground">
                        Langkah 2 (khusus lintas-form):
                      </strong>{" "}
                      menampilkan daftar batas kritis yang diubah, ringkasan dampak K2 ↔ K3,
                      Status Medis, Kesehatan Jiwa, SKILAS &amp; AKS, serta kotak centang
                      persetujuan wajib sebelum tombol <em>Konfirmasi &amp; Simpan</em> aktif.
                      Jendela ini juga tidak memiliki tombol X, klik luar, Esc, maupun tombol Batal;
                      gunakan tombol <em>Kembali</em> di sebelah kiri tombol simpan untuk kembali ke
                      Langkah 1.
                    </li>
                  </ul>
                </div>
              </div>
            </SubAccordion>

            {/* Bab 2 */}
            <SubAccordion
              id="panduan-bab-2"
              title="Bab 2. Tata Cara Penggunaan"
              subtitle="7 langkah berurutan untuk mengubah, meninjau dampak, dan menyimpan aturan dengan aman."
              icon={ListChecks}
              isOpen={openChapters.bab2}
              onToggle={() => toggleChapter("bab2")}
            >
              <div className="space-y-2.5">
                <ol className="list-decimal list-outside pl-4 space-y-1.5">
                  <li>
                    Pastikan tidak ada antrean aktif hari ini (WIB) sehingga banner kunci tidak
                    muncul dan kolom edit dapat digunakan.
                  </li>
                  <li>
                    (Opsional) Pilih dropdown filter{" "}
                    <strong className="font-semibold text-foreground">
                      Kelompok Sasaran
                    </strong>{" "}
                    di header kartu{" "}
                    <strong className="font-semibold text-foreground">
                      Editor Rentang Usia Berantai
                    </strong>{" "}
                    untuk memfokuskan tampilan baris yang ingin diubah.
                  </li>
                  <li>
                    Ubah <strong className="font-semibold text-foreground">Batas Atas</strong>{" "}
                    kategori yang diperlukan menggunakan tombol <strong>−</strong>/<strong>+</strong>{" "}
                    atau ketik angka langsung. Contoh menurunkan batas Apras ke 59 bln: turunkan
                    terlebih dahulu batas atas <strong className="font-semibold text-foreground">Balita</strong>{" "}
                    (mis. dari 59 menjadi 47 bln), barulah turunkan{" "}
                    <strong className="font-semibold text-foreground">Apras</strong> dari 71 menjadi
                    59 bln.
                  </li>
                  <li>
                    Tinjau indikator ringkas 1 baris di header editor (atau buka{" "}
                    <em>Garis Waktu Rentang Usia</em> di panduan ini) serta panel{" "}
                    <em>Pratinjau Dampak Perubahan</em> termasuk filter opsional{" "}
                    <strong>Domisili</strong>, <strong>Wilayah RW</strong>, dan{" "}
                    <strong>Wilayah RT</strong>.
                  </li>
                  <li>
                    (Opsional) Gunakan <em>Reset Draft</em> untuk membatalkan perubahan draf, atau{" "}
                    <em>Kembalikan ke Default Posyandu ILP</em> untuk memuat kembali angka standar.
                  </li>
                  <li>
                    Klik <em>Simpan Perubahan</em>, lalu selesaikan pop-up konfirmasi 1 langkah
                    (intra-form) atau 2 langkah beserta centang persetujuan (lintas-form).
                  </li>
                  <li>
                    Verifikasi hasil penyimpanan pada banner notifikasi, panel{" "}
                    <em>Riwayat Perubahan Aturan</em>, serta catatan audit pada{" "}
                    <code>log_aktivitas</code>.
                  </li>
                </ol>
                <div className="rounded-lg border border-amber-200 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
                  <strong className="font-semibold">Catatan keamanan antrean:</strong> bila ada
                  antrean baru masuk saat pop-up konfirmasi sedang terbuka, tombol simpan akan
                  otomatis terkunci dan server tetap menolak penyimpanan.
                </div>
              </div>
            </SubAccordion>

            {/* Bab 3 */}
            <SubAccordion
              id="panduan-bab-3"
              title="Bab 3. Dampak Perubahan Aturan Usia Sasaran"
              subtitle="Perbedaan aspek yang langsung ikut berubah dan aspek yang tetap aman tidak berubah."
              icon={Scale}
              isOpen={openChapters.bab3}
              onToggle={() => toggleChapter("bab3")}
            >
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">
                    3.1 Aspek yang Langsung Berubah
                  </p>
                  <ul className="list-disc list-outside pl-4 space-y-1">
                    <li>
                      Pengelompokan sasaran warga aktif dihitung ulang real-time dari{" "}
                      <code>tanggal_lahir</code> (dan <code>tanggal_meninggal</code> bila ada).
                    </li>
                    <li>
                      Snapshot sasaran dan cache statistik bulan berjalan otomatis disinkronkan.
                    </li>
                    <li>
                      Jalur formulir skrining dan kluster pelayanan ikut menyesuaikan pada batas{" "}
                      <em>Apras ↔ Anak</em>, <em>Remaja ↔ Dewasa</em>, serta{" "}
                      <em>Dewasa ↔ Lansia</em>.
                    </li>
                    <li>
                      Kelayakan Status Medis perempuan (Ibu Hamil, Ibu Nifas, Ibu Menyusui) ikut
                      menyesuaikan rentang baru: data lama tidak dihapus, tetapi bila usia keluar
                      rentang maka tidak lagi di-override sebagai Status Medis dan akses form
                      maternal dikunci.
                    </li>
                    <li>
                      Laporan rekapitulasi bulan berjalan dan ekspor Excel menampilkan label dan
                      pengelompokan sesuai aturan aktif.
                    </li>
                    <li>
                      Jejak audit tercatat di <em>Riwayat Perubahan Aturan</em> dan{" "}
                      <code>log_aktivitas</code>.
                    </li>
                  </ul>
                </div>

                <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1.5">
                  <p className="font-semibold text-foreground">
                    3.2 Aspek yang Tidak Berubah (Tetap Aman)
                  </p>
                  <ul className="list-disc list-outside pl-4 space-y-1">
                    <li>
                      Arsip laporan dan snapshot bulan lampau bersifat tetap (<em>immutable</em>)
                      dan tidak dihitung ulang.
                    </li>
                    <li>
                      Aturan klinis internal di dalam formulir skrining tidak ikut bergeser.
                    </li>
                    <li>
                      Data master warga tetap utuh, termasuk <em>freeze date</em> usia bagi warga
                      berstatus meninggal.
                    </li>
                    <li>
                      Proteksi kunci antrean aktif tetap dijaga di sisi backend (server) sehingga
                      tidak dapat dilewati.
                    </li>
                  </ul>
                </div>
              </div>
            </SubAccordion>

            {/* Bab 4 */}
            <SubAccordion
              id="panduan-bab-4"
              title="Bab 4. Simulasi Dampak pada Form Skrining, Rekapitulasi, dan Register"
              subtitle="Contoh dampak nyata pada 4 skenario perubahan rentang usia beserta ambang klinis baku."
              icon={AlertTriangle}
              isOpen={openChapters.bab4}
              onToggle={() => toggleChapter("bab4")}
            >
              <div className="space-y-2.5">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1">
                    <p className="font-semibold text-foreground">
                      4.1 Intra-Form: Bayi 0–11 → 0–5 bln
                    </p>
                    <p>
                      Balita otomatis menjadi 6–59 bln. Warga usia 6–11 bln berpindah dari{" "}
                      <em>Bayi</em> ke <em>Balita</em>, namun tetap di Kluster 2 dan tetap memakai{" "}
                      <em>Form Bayi/Balita/Apras</em>. Label rekapitulasi bulan berjalan dan ekspor
                      Excel menyesuaikan rentang baru (mis. 0–5 bln &amp; 6–71 bln), sementara arsip
                      bulan lampau tetap utuh.
                    </p>
                  </div>

                  <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1">
                    <p className="font-semibold text-foreground">
                      4.2 Lintas-Form K2: Apras 60–71 → 48–59 bln
                    </p>
                    <p>
                      (Dilakukan setelah Balita diturunkan ke 12–47 bln.) Anak otomatis mulai di usia{" "}
                      <strong className="font-semibold text-foreground">5 tahun</strong>. Anak usia
                      60–71 bln (5 tahun) berpindah dari <em>Form Bayi/Balita/Apras</em> ke{" "}
                      <em>Form Anak/Remaja</em> (tetap di Kluster 2). Wajib konfirmasi ganda.
                    </p>
                  </div>

                  <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1">
                    <p className="font-semibold text-foreground">
                      4.3 Lintas-Kluster: Remaja 10–17 → 10–19 thn
                    </p>
                    <p>
                      Dewasa otomatis mulai di usia{" "}
                      <strong className="font-semibold text-foreground">20 tahun</strong>. Warga
                      usia 18–19 thn berpindah dari Kluster 3 (<em>Form Dewasa/Lansia</em> &amp;{" "}
                      <em>Form Kesehatan Jiwa</em>) ke Kluster 2 (<em>Form Anak/Remaja</em>).
                      Kewajiban tahunan dan header <em>Form Kesehatan Jiwa</em> bergeser ke{" "}
                      <strong>≥ 20 tahun</strong>. Wajib konfirmasi ganda.
                    </p>
                  </div>

                  <div className="rounded-lg border border-border/70 bg-card p-3 space-y-1">
                    <p className="font-semibold text-foreground">
                      4.4 Dewasa ↔ Lansia: Dewasa 18–59 → 18–64 thn
                    </p>
                    <p>
                      Lansia otomatis mulai di usia{" "}
                      <strong className="font-semibold text-foreground">65 tahun</strong>. Warga
                      usia 60–64 thn tidak lagi diwajibkan <em>Form SKILAS &amp; AKS</em> (tetap di
                      Kluster 3). Batas atas kelayakan <em>Status Medis</em> perempuan ikut naik
                      menjadi <strong>&lt; 65 tahun</strong>. Wajib konfirmasi ganda.
                    </p>
                  </div>
                </div>

                <div className="rounded-lg border border-slate-200 bg-slate-50/80 px-3 py-2 text-[11px] text-slate-700">
                  <strong className="font-semibold text-slate-900">
                    Ambang klinis baku tetap dipertahankan:
                  </strong>{" "}
                  pemeriksaan tensi, gula darah, dan lingkar perut remaja{" "}
                  <strong className="font-semibold text-slate-900">≥ 15 tahun</strong>; skrining
                  anemia remaja putri{" "}
                  <strong className="font-semibold text-slate-900">≥ 10 tahun</strong>; serta
                  skrining PUMA/PPOK{" "}
                  <strong className="font-semibold text-slate-900">≥ 40 tahun</strong>.
                </div>
              </div>
            </SubAccordion>

            {/* Bab 5 */}
            <SubAccordion
              id="panduan-bab-5"
              title="Bab 5. Catatan Praktis bagi Bidan"
              subtitle="Rekomendasi waktu terbaik melakukan perubahan dan indikator medis yang tidak berubah."
              icon={Lightbulb}
              isOpen={openChapters.bab5}
              onToggle={() => toggleChapter("bab5")}
            >
              <ul className="list-disc list-outside pl-4 space-y-1.5">
                <li>
                  Perubahan aturan usia <strong className="font-semibold text-foreground">aman dilakukan</strong>{" "}
                  karena arsip bulan lampau tidak berubah, data warga tidak terhapus, dan pratinjau
                  dampak selalu ditampilkan sebelum menyimpan.
                </li>
                <li>
                  <strong className="font-semibold text-foreground">Waktu terbaik:</strong> awal
                  bulan sebelum pelayanan Posyandu dimulai dan dalam kondisi tidak ada antrean aktif
                  hari itu.
                </li>
                <li>
                  <strong className="font-semibold text-foreground">
                    Standar indikator medis khusus tetap dipertahankan:
                  </strong>{" "}
                  pemeriksaan remaja tensi/gula darah/lingkar perut{" "}
                  <strong>≥ 15 tahun</strong>, anemia remaja putri{" "}
                  <strong>≥ 10 tahun</strong>, skrining PUMA/PPOK{" "}
                  <strong>≥ 40 tahun</strong>, serta batas bawah <em>Status Medis</em> minimal{" "}
                  <strong>10 tahun</strong>.
                </li>
              </ul>
            </SubAccordion>
          </div>

          {/* ── Tombol Tutup Cepat di Bagian Bawah Panduan ── */}
          <div className="pt-1 flex justify-center">
            <button
              type="button"
              id="btn-tutup-panduan-status-usia-bawah"
              onClick={() => setIsOpen(false)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors cursor-pointer"
            >
              <ChevronDown className="h-3.5 w-3.5 rotate-180" aria-hidden="true" />
              <span>Tutup Panduan</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
