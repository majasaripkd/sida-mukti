"use client";

import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import {
  AlertCircle,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Download,
  FileSpreadsheet,
  FileText,
  Info,
  Layers,
  Loader2,
  MapPin,
  Sparkles,
  UserCheck,
  UserX,
  Users,
  Percent,
  Search,
  Table2,
  X,
} from "lucide-react";
import { MenuPage } from "@/components/menu-page";
import { MenuHeaderCard } from "@/components/ui/menu-header-card";
import { useRegisterHeaderSync } from "@/components/header-sync-provider";
import { ModalSnapshotBelumTersedia } from "@/components/laporan/modal-snapshot-belum-tersedia";
import { Button } from "@/components/ui/button";
import { OP_REVEAL_DELAY, revealStyle } from "@/components/ui/stagger";
import { cn } from "@/lib/utils";
import {
  extractResponseErrorMessage,
  fetchClient,
  getFriendlyErrorMessage,
  isAbortError,
  readJsonSafely,
} from "@/lib/fetch-client";
import {
  buildStatusUsiaLabels,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";
import {
  type JenisLaporan,
  type SasaranLaporanOption,
  getSasaranLaporanOptions,
  SASARAN_LAPORAN_OPTIONS,
  BULAN_LAPORAN_OPTIONS,
} from "./modal-ekspor-laporan";
import { useWilayahOptions } from "@/hooks/use-wilayah-options";
import {
  buildRtFilterOptions,
  buildRwFilterOptions,
  normalizeRtFilterValue,
} from "@/lib/wilayah-config";
import type {
  BulanKolom,
  DataRegisterResult,
  HasilEngineLaporan,
  HasilEngineLaporanTahunan,
  NilaiLaporan,
  RekapitulasiAnakRemaja,
  RekapitulasiBayiBalitaApras,
  RekapitulasiDewasaLansia,
  RekapitulasiIbuHamilNifasMenyusui,
} from "@/server/laporan";

// ─── Konstanta Lokal ──────────────────────────────────────────────────────────

const NAMA_BULAN_MAP: Record<string, string> = {
  "1": "Januari",
  "2": "Februari",
  "3": "Maret",
  "4": "April",
  "5": "Mei",
  "6": "Juni",
  "7": "Juli",
  "8": "Agustus",
  "9": "September",
  "10": "Oktober",
  "11": "November",
  "12": "Desember",
};

const BULAN_KOLOM_LIST: readonly BulanKolom[] = [
  "Jan",
  "Feb",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agust",
  "Sept",
  "Okt",
  "Nov",
  "Des",
];

const REGISTER_PREVIEW_PAGE_SIZE = 50;

// ─── Helpers ──────────────────────────────────────────────────────────────────

function generatePreviewFilename(
  jenisFile: JenisLaporan,
  sasaranId: string,
  rw: string,
  rt: string,
  bulan: string,
  tahun: number,
): string {
  const sasaranMap: Record<string, string> = {
    "Bayi/Balita/Apras": "Bayi-Balita-Apras",
    "Anak/Remaja": "Anak-Remaja",
    "Ibu Hamil/Nifas/Menyusui": "Ibu-Hamil-Nifas-Menyusui",
    "Dewasa/Lansia": "Dewasa-Lansia",
  };
  const sasaranClean = sasaranMap[sasaranId] || sasaranId.replace(/\//g, "-");

  const rwPart =
    rw === "SEMUA" || !rw ? "Semua_RW" : `RW_${rw.trim().padStart(2, "0")}`;
  const rtCode = normalizeRtFilterValue(rt);
  const rtPart = rtCode ? `_RT_${rtCode}` : "";

  let bulanPart = "Tahunan";
  if (jenisFile === "Tabel_Rekapitulasi" && bulan !== "all") {
    bulanPart = NAMA_BULAN_MAP[bulan] || `Bulan_${bulan}`;
  }

  return `${jenisFile}_${sasaranClean}_${rwPart}${rtPart}_${bulanPart}_${tahun}.xlsx`;
}

function getCurrentWibYearMonth(): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(new Date());

  const now = new Date();
  return {
    year: parseInt(parts.find((p) => p.type === "year")?.value ?? String(now.getFullYear()), 10),
    month: parseInt(parts.find((p) => p.type === "month")?.value ?? String(now.getMonth() + 1), 10),
  };
}

function isBulanMasaDepanWib(bulan: number, tahun: number): boolean {
  const current = getCurrentWibYearMonth();
  if (tahun > current.year) return true;
  if (tahun === current.year && bulan > current.month) return true;
  return false;
}

function formatWibTime(): string {
  return new Date().toLocaleTimeString("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatNumberId(value: number): string {
  return new Intl.NumberFormat("id-ID").format(value);
}

function formatPercentId(value: number): string {
  return `${value.toLocaleString("id-ID", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 1,
    maximumFractionDigits: 1,
  })}%`;
}

function formatNilaiCell(
  nilai: NilaiLaporan<number> | undefined,
  tipe: "numerik" | "teks" = "numerik",
): { text: string; isBlank: boolean } {
  if (!nilai) {
    return { text: tipe === "teks" ? "-" : "0", isBlank: false };
  }
  if (nilai.tipe === "blank") {
    return { text: "", isBlank: true };
  }
  if (nilai.tipe === "nihil_aktif") {
    return { text: tipe === "teks" ? "-" : "0", isBlank: false };
  }
  return { text: formatNumberId(nilai.nilai), isBlank: false };
}

function formatTanggalLahirSingkat(raw: string): string {
  if (!raw || raw === "-") return "-";
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  return raw;
}

// ─── Definisi Indikator Rekapitulasi (Sesuai Struktur Engine Backend) ─────────

interface RekapIndicatorDef {
  key: string;
  kelompok: string;
  label: string;
  extract: (report: Extract<HasilEngineLaporan, { snapshot_tersedia: true }>) => NilaiLaporan<number> | undefined;
}

function getIndicatorsForOutput(
  outputId: string,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): RekapIndicatorDef[] {
  const labels = buildStatusUsiaLabels(aturan);
  if (outputId === "Ibu Hamil/Nifas/Menyusui") {
    const r = (rep: Extract<HasilEngineLaporan, { snapshot_tersedia: true }>): RekapitulasiIbuHamilNifasMenyusui | undefined =>
      rep.rekapitulasi_ibu_hamil_nifas_menyusui;
    return [
      { key: "sasaran_bumil", kelompok: "Sasaran & Kehadiran", label: "Total Sasaran — Ibu Hamil", extract: (rep) => r(rep)?.jumlah_sasaran.ibu_hamil },
      { key: "sasaran_nifas", kelompok: "Sasaran & Kehadiran", label: "Total Sasaran — Ibu Nifas / Menyusui", extract: (rep) => r(rep)?.jumlah_sasaran.ibu_nifas_menyusui },
      { key: "datang_bumil", kelompok: "Sasaran & Kehadiran", label: "Datang — Ibu Hamil", extract: (rep) => r(rep)?.datang.ibu_hamil },
      { key: "datang_nifas", kelompok: "Sasaran & Kehadiran", label: "Datang — Ibu Nifas / Menyusui", extract: (rep) => r(rep)?.datang.ibu_nifas_menyusui },
      { key: "td_bumil", kelompok: "Sasaran & Kehadiran", label: "Tidak Datang — Ibu Hamil", extract: (rep) => r(rep)?.tidak_datang.ibu_hamil },
      { key: "td_nifas", kelompok: "Sasaran & Kehadiran", label: "Tidak Datang — Ibu Nifas / Menyusui", extract: (rep) => r(rep)?.tidak_datang.ibu_nifas_menyusui },
      { key: "bb_hijau", kelompok: "Pemeriksaan & Pengukuran", label: "Berat Badan — Sesuai (Hijau)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.hijau },
      { key: "bb_merah", kelompok: "Pemeriksaan & Pengukuran", label: "Berat Badan — Risiko (Merah)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.merah },
      { key: "lila_hijau", kelompok: "Pemeriksaan & Pengukuran", label: "LiLA — Normal (Hijau)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lingkar_lengan_atas.hijau },
      { key: "lila_kek", kelompok: "Pemeriksaan & Pengukuran", label: "LiLA — KEK (Merah)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lingkar_lengan_atas.merah_kek },
      { key: "tensi_hijau", kelompok: "Pemeriksaan & Pengukuran", label: "Tekanan Darah — Normal (Hijau)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.tekanan_darah.hijau },
      { key: "tensi_merah", kelompok: "Pemeriksaan & Pengukuran", label: "Tekanan Darah — Risiko (Merah)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.tekanan_darah.merah },
      { key: "tbc", kelompok: "Pemeriksaan & Pengukuran", label: "Bergejala TBC (≥ 2 gejala)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.bergejala_tbc.memenuhi_2_gejala },
      { key: "ttd_dapat", kelompok: "Intervensi & Layanan", label: "Ibu Hamil Mendapat TTD", extract: (rep) => r(rep)?.ttd.jumlah_ibu_hamil_mendapatkan_ttd },
      { key: "ttd_rutin", kelompok: "Intervensi & Layanan", label: "Konsumsi TTD — Setiap Hari", extract: (rep) => r(rep)?.ttd.ibu_hamil_konsumsi_ttd.setiap_hari },
      { key: "ttd_tidak", kelompok: "Intervensi & Layanan", label: "Konsumsi TTD — Tidak Setiap Hari", extract: (rep) => r(rep)?.ttd.ibu_hamil_konsumsi_ttd.tidak },
      { key: "pmt_dapat", kelompok: "Intervensi & Layanan", label: "Ibu Hamil KEK Mendapat PMT", extract: (rep) => r(rep)?.pmt_bumil_kek.jumlah_ibu_hamil_mendapatkan_pmt },
      { key: "pmt_rutin", kelompok: "Intervensi & Layanan", label: "Konsumsi PMT — Setiap Hari", extract: (rep) => r(rep)?.pmt_bumil_kek.ibu_hamil_konsumsi_pmt.setiap_hari },
      { key: "pmt_tidak", kelompok: "Intervensi & Layanan", label: "Konsumsi PMT — Tidak Setiap Hari", extract: (rep) => r(rep)?.pmt_bumil_kek.ibu_hamil_konsumsi_pmt.tidak },
      { key: "kelas_ya", kelompok: "Intervensi & Layanan", label: "Mengikuti Kelas Ibu Hamil — Ya", extract: (rep) => r(rep)?.jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil.ya },
      { key: "kelas_tidak", kelompok: "Intervensi & Layanan", label: "Mengikuti Kelas Ibu Hamil — Tidak", extract: (rep) => r(rep)?.jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil.tidak },
      { key: "vita_ya", kelompok: "Intervensi & Layanan", label: "Ibu Nifas Mendapat Vitamin A — Ya", extract: (rep) => r(rep)?.jumlah_ibu_nifas_mendapatkan_vitamin_a.ya },
      { key: "vita_tidak", kelompok: "Intervensi & Layanan", label: "Ibu Nifas Mendapat Vitamin A — Tidak", extract: (rep) => r(rep)?.jumlah_ibu_nifas_mendapatkan_vitamin_a.tidak },
      { key: "kb_ya", kelompok: "Intervensi & Layanan", label: "KB Pasca Persalinan — Ya", extract: (rep) => r(rep)?.jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan.ya },
      { key: "kb_tidak", kelompok: "Intervensi & Layanan", label: "KB Pasca Persalinan — Tidak", extract: (rep) => r(rep)?.jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan.tidak },
      { key: "edukasi", kelompok: "Edukasi & Rujukan", label: "Mendapatkan Edukasi", extract: (rep) => r(rep)?.jumlah_ibu_hamil_nifas_menyusui_mendapatkan_edukasi },
      { key: "rujuk_bumil", kelompok: "Edukasi & Rujukan", label: "Dirujuk — Ibu Hamil", extract: (rep) => r(rep)?.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_hamil },
      { key: "rujuk_nifas", kelompok: "Edukasi & Rujukan", label: "Dirujuk — Ibu Nifas / Menyusui", extract: (rep) => r(rep)?.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_nifas_menyusui },
    ];
  }

  if (outputId === "Bayi/Balita/Apras") {
    const r = (rep: Extract<HasilEngineLaporan, { snapshot_tersedia: true }>): RekapitulasiBayiBalitaApras | undefined =>
      rep.rekapitulasi_bayi_balita_apras;
    return [
      { key: "sasaran_0_5", kelompok: "Sasaran & Kehadiran", label: `Total Sasaran — Bayi (${labels.bayiShort})`, extract: (rep) => r(rep)?.jumlah_sasaran.bayi_0_5_bulan },
      { key: "sasaran_6_71", kelompok: "Sasaran & Kehadiran", label: `Total Sasaran — Balita/Apras (${labels.balitaAprasShort})`, extract: (rep) => r(rep)?.jumlah_sasaran.balita_apras_6_71_bulan },
      { key: "datang_0_5", kelompok: "Sasaran & Kehadiran", label: `Datang — Bayi (${labels.bayiShort})`, extract: (rep) => r(rep)?.datang.bayi_0_5_bulan },
      { key: "datang_6_71", kelompok: "Sasaran & Kehadiran", label: `Datang — Balita/Apras (${labels.balitaAprasShort})`, extract: (rep) => r(rep)?.datang.balita_apras_6_71_bulan },
      { key: "td_0_5", kelompok: "Sasaran & Kehadiran", label: `Tidak Datang — Bayi (${labels.bayiShort})`, extract: (rep) => r(rep)?.tidak_datang.bayi_0_5_bulan },
      { key: "td_6_71", kelompok: "Sasaran & Kehadiran", label: `Tidak Datang — Balita/Apras (${labels.balitaAprasShort})`, extract: (rep) => r(rep)?.tidak_datang.balita_apras_6_71_bulan },
      { key: "ceklis_lengkap", kelompok: "Pemeriksaan & Pemantauan", label: "Ceklis Perkembangan — Lengkap", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.balita_dengan_ceklis_perkembangan.lengkap },
      { key: "ceklis_tidak", kelompok: "Pemeriksaan & Pemantauan", label: "Ceklis Perkembangan — Tidak Lengkap", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.balita_dengan_ceklis_perkembangan.tidak_lengkap },
      { key: "bb_naik", kelompok: "Pemeriksaan & Pemantauan", label: "BB/U — Naik (N)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.naik_n },
      { key: "bb_t_bgm", kelompok: "Pemeriksaan & Pemantauan", label: "BB/U — Tidak Naik / BGM / Atas Oranye", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.tidak_naik_bgm_atas_oranye },
      { key: "bb_gizi_baik", kelompok: "Pemeriksaan & Pemantauan", label: "BB/U — Gizi Baik", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.gizi_baik },
      { key: "bb_gizi_lain", kelompok: "Pemeriksaan & Pemantauan", label: "BB/U — Gizi Buruk / Kurang / Lebih / Obesitas", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.gizi_buruk_kurang_lebih_obesitas },
      { key: "pb_normal", kelompok: "Pemeriksaan & Pemantauan", label: "PB/U atau TB/U — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_pb_tb_usia_0_5_tahun.normal },
      { key: "pb_tidak_normal", kelompok: "Pemeriksaan & Pemantauan", label: "PB/U atau TB/U — Sangat Pendek / Pendek / Tinggi", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_pb_tb_usia_0_5_tahun.sangat_pendek_pendek_tinggi_melebihi },
      { key: "bb_pb_baik", kelompok: "Pemeriksaan & Pemantauan", label: "BB/PB atau BB/TB — Gizi Baik", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_bb_pb_atau_bb_tb.gizi_baik },
      { key: "bb_pb_lain", kelompok: "Pemeriksaan & Pemantauan", label: "BB/PB atau BB/TB — Gizi Buruk / Kurang / Lebih / Obesitas", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_bb_pb_atau_bb_tb.gizi_buruk_kurang_lebih_obesitas },
      { key: "lk_normal", kelompok: "Pemeriksaan & Pemantauan", label: "Lingkar Kepala — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_lingkar_kepala.normal },
      { key: "lk_tidak_normal", kelompok: "Pemeriksaan & Pemantauan", label: "Lingkar Kepala — Melebihi / Kurang Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_lingkar_kepala.melebihi_kurang_normal },
      { key: "lila_normal", kelompok: "Pemeriksaan & Pemantauan", label: "LiLA — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.lingkar_lengan_atas.normal },
      { key: "lila_kurang", kelompok: "Pemeriksaan & Pemantauan", label: "LiLA — Gizi Kurang / Buruk", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.lingkar_lengan_atas.gizi_kurang_buruk },
      { key: "tbc", kelompok: "Pemeriksaan & Pemantauan", label: "Bergejala TBC (≥ 2 gejala)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bergejala_tbc.memenuhi_2_gejala },
      { key: "asi", kelompok: "Intervensi & Layanan", label: `ASI Eksklusif (0–${labels.aprasMaxBulan} bln)`, extract: (rep) => r(rep)?.jumlah_bayi_balita_mendapat.asi_eksklusif_0_5_bulan },
      { key: "mp_asi", kelompok: "Intervensi & Layanan", label: `MP-ASI Sesuai (0–${labels.aprasMaxBulan} bln)`, extract: (rep) => r(rep)?.jumlah_bayi_balita_mendapat.mp_asi_6_71_bulan_sesuai },
      { key: "imunisasi", kelompok: "Intervensi & Layanan", label: "Mendapat Imunisasi", extract: (rep) => r(rep)?.jumlah_bayi_balita_mendapat.imunisasi },
      { key: "vit_a", kelompok: "Intervensi & Layanan", label: "Mendapat Vitamin A", extract: (rep) => r(rep)?.jumlah_bayi_balita_mendapat.vitamin_a },
      { key: "obat_cacing", kelompok: "Intervensi & Layanan", label: "Mendapat Obat Cacing", extract: (rep) => r(rep)?.jumlah_bayi_balita_mendapat.obat_cacing },
      { key: "mt_lokal", kelompok: "Intervensi & Layanan", label: "Mendapat MT Pangan Lokal", extract: (rep) => r(rep)?.jumlah_bayi_balita_mendapat.mt_pangan_lokal },
      { key: "edukasi", kelompok: "Edukasi & Rujukan", label: "Mendapatkan Edukasi", extract: (rep) => r(rep)?.jumlah_bayi_balita_mendapat.jumlah_sasaran_mendapatkan_edukasi },
      { key: "sakit", kelompok: "Edukasi & Rujukan", label: "Jumlah Balita Sakit", extract: (rep) => r(rep)?.jumlah_balita_sakit },
      { key: "rujuk_0_5", kelompok: "Edukasi & Rujukan", label: `Dirujuk — Bayi (${labels.bayiShort})`, extract: (rep) => r(rep)?.jumlah_sasaran_dirujuk.bayi_0_5_bulan },
      { key: "rujuk_6_71", kelompok: "Edukasi & Rujukan", label: `Dirujuk — Balita/Apras (${labels.balitaAprasShort})`, extract: (rep) => r(rep)?.jumlah_sasaran_dirujuk.balita_apras_6_bulan_6_tahun },
    ];
  }

  if (outputId === "Anak/Remaja") {
    const r = (rep: Extract<HasilEngineLaporan, { snapshot_tersedia: true }>): RekapitulasiAnakRemaja | undefined =>
      rep.rekapitulasi_anak_remaja;
    return [
      { key: "sasaran_6_9", kelompok: "Sasaran & Kehadiran", label: `Total Sasaran — Usia ${labels.anakShort}`, extract: (rep) => r(rep)?.jumlah_sasaran.usia_6_9_tahun },
      { key: "sasaran_10_17", kelompok: "Sasaran & Kehadiran", label: `Total Sasaran — Usia ${labels.remajaShort}`, extract: (rep) => r(rep)?.jumlah_sasaran.usia_10_17_tahun },
      { key: "datang_6_9", kelompok: "Sasaran & Kehadiran", label: `Datang — Usia ${labels.anakShort}`, extract: (rep) => r(rep)?.jumlah_sasaran.datang.usia_6_9_tahun },
      { key: "datang_10_17", kelompok: "Sasaran & Kehadiran", label: `Datang — Usia ${labels.remajaShort}`, extract: (rep) => r(rep)?.jumlah_sasaran.datang.usia_10_17_tahun },
      { key: "td_6_9", kelompok: "Sasaran & Kehadiran", label: `Tidak Datang — Usia ${labels.anakShort}`, extract: (rep) => r(rep)?.jumlah_sasaran.tidak_datang.usia_6_9_tahun },
      { key: "td_10_17", kelompok: "Sasaran & Kehadiran", label: `Tidak Datang — Usia ${labels.remajaShort}`, extract: (rep) => r(rep)?.jumlah_sasaran.tidak_datang.usia_10_17_tahun },
      { key: "imt_sk", kelompok: "IMT & Pengukuran", label: "IMT — Sangat Kurus", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.imt.sangat_kurus },
      { key: "imt_k", kelompok: "IMT & Pengukuran", label: "IMT — Kurus", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.imt.kurus },
      { key: "imt_n", kelompok: "IMT & Pengukuran", label: "IMT — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.imt.normal },
      { key: "imt_g", kelompok: "IMT & Pengukuran", label: "IMT — Gemuk", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.imt.gemuk },
      { key: "imt_o", kelompok: "IMT & Pengukuran", label: "IMT — Obesitas", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.imt.obesitas },
      { key: "lp_15", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Lingkar Perut (cm)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.lingkar_perut_cm },
      { key: "td_rendah", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Tekanan Darah — Rendah", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.tekanan_darah.rendah },
      { key: "td_normal", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Tekanan Darah — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.tekanan_darah.normal },
      { key: "td_tinggi", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Tekanan Darah — Tinggi", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.tekanan_darah.tinggi },
      { key: "gd_rendah", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Gula Darah — Rendah", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.gula_darah.rendah },
      { key: "gd_normal", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Gula Darah — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.gula_darah.normal },
      { key: "gd_tinggi", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Gula Darah — Tinggi", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.gula_darah.tinggi },
      { key: "anemia_ya", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Remaja Putri — Anemia", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.remaja_perempuan.anemia },
      { key: "anemia_tidak", kelompok: "Remaja Usia ≥ 15 Tahun", label: "Remaja Putri — Tidak Anemia", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.remaja_perempuan.tidak_anemia },
      { key: "tbc", kelompok: "Skrining Tambahan & Rujukan", label: "Bergejala TBC (≥ 2 gejala)", extract: (rep) => r(rep)?.bergejala_tbc.memenuhi_gejala_ge_2 },
      { key: "heeadsss", kelompok: "Skrining Tambahan & Rujukan", label: "HEEADSSS — Bermasalah", extract: (rep) => r(rep)?.skrining_masalah_kesehatan_heeadsss.bermasalah },
      { key: "edukasi", kelompok: "Skrining Tambahan & Rujukan", label: "Mendapatkan Edukasi", extract: (rep) => r(rep)?.jumlah_anak_remaja_mendapatkan_edukasi },
      { key: "rujuk", kelompok: "Skrining Tambahan & Rujukan", label: "Dirujuk", extract: (rep) => r(rep)?.jumlah_anak_remaja_dirujuk },
    ];
  }

  // Default: Dewasa/Lansia (K3)
  const r = (rep: Extract<HasilEngineLaporan, { snapshot_tersedia: true }>): RekapitulasiDewasaLansia | undefined =>
    rep.rekapitulasi_dewasa_lansia;
  return [
    { key: "imt_sk", kelompok: "IMT Dewasa / Lansia", label: "IMT — Sangat Kurus", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.sangat_kurus },
    { key: "imt_k", kelompok: "IMT Dewasa / Lansia", label: "IMT — Kurus", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.kurus },
    { key: "imt_n", kelompok: "IMT Dewasa / Lansia", label: "IMT — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.normal },
    { key: "imt_g", kelompok: "IMT Dewasa / Lansia", label: "IMT — Gemuk", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.gemuk },
    { key: "imt_o", kelompok: "IMT Dewasa / Lansia", label: "IMT — Obesitas", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.obesitas },
    { key: "lp_l", kelompok: "Pengukuran & Skrining", label: "Lingkar Perut Laki-laki (> 90 cm)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.lingkar_perut.laki_laki_gt_90_cm },
    { key: "lp_p", kelompok: "Pengukuran & Skrining", label: "Lingkar Perut Perempuan (> 80 cm)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.lingkar_perut.perempuan_gt_80_cm },
    { key: "td_r", kelompok: "Pengukuran & Skrining", label: "Tekanan Darah — Rendah", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.tekanan_darah.rendah },
    { key: "td_n", kelompok: "Pengukuran & Skrining", label: "Tekanan Darah — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.tekanan_darah.normal },
    { key: "td_t", kelompok: "Pengukuran & Skrining", label: "Tekanan Darah — Tinggi", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.tekanan_darah.tinggi },
    { key: "gd_r", kelompok: "Pengukuran & Skrining", label: "Gula Darah — Rendah", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.gula_darah.rendah },
    { key: "gd_n", kelompok: "Pengukuran & Skrining", label: "Gula Darah — Normal", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.gula_darah.normal },
    { key: "gd_t", kelompok: "Pengukuran & Skrining", label: "Gula Darah — Tinggi", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.gula_darah.tinggi },
    { key: "kj_le5", kelompok: "Kesehatan Jiwa & PUMA/PPOK", label: "Kesehatan Jiwa — Skor ≤ 5", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.skrining_kesehatan_jiwa.le_5 },
    { key: "kj_ge6", kelompok: "Kesehatan Jiwa & PUMA/PPOK", label: "Kesehatan Jiwa — Skor ≥ 6", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.skrining_kesehatan_jiwa.ge_6 },
    { key: "kj_ide", kelompok: "Kesehatan Jiwa & PUMA/PPOK", label: "Pikiran Mengakhiri Hidup — Ya", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.skrining_kesehatan_jiwa.pikiran_mengakhiri_hidup_ya },
    { key: "puma_n", kelompok: "Kesehatan Jiwa & PUMA/PPOK", label: "PUMA/PPOK — Normal (≤ 6)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.skrining_puma_ppok.normal_le_6 },
    { key: "puma_t", kelompok: "Kesehatan Jiwa & PUMA/PPOK", label: "PUMA/PPOK — Tinggi (> 6)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.skrining_puma_ppok.tinggi_gt_6 },
    { key: "aks_m", kelompok: "Lansia — AKS", label: "Kategori A — Mandiri (M)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_a.m },
    { key: "aks_r", kelompok: "Lansia — AKS", label: "Kategori B — Ringan (R)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_b.r },
    { key: "aks_s", kelompok: "Lansia — AKS", label: "Kategori B — Sedang (S)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_b.s },
    { key: "aks_b", kelompok: "Lansia — AKS", label: "Kategori C — Berat (B)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_c.b },
    { key: "aks_t", kelompok: "Lansia — AKS", label: "Kategori C — Total (T)", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_c.t },
    { key: "sk_kog_y", kelompok: "Lansia — SKILAS", label: "Kognitif — Ya", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.kognitif.ya },
    { key: "sk_kog_t", kelompok: "Lansia — SKILAS", label: "Kognitif — Tidak", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.kognitif.tidak },
    { key: "sk_ger_y", kelompok: "Lansia — SKILAS", label: "Gerak — Ya", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.gerak.ya },
    { key: "sk_ger_t", kelompok: "Lansia — SKILAS", label: "Gerak — Tidak", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.gerak.tidak },
    { key: "sk_mal_y", kelompok: "Lansia — SKILAS", label: "Malnutrisi — Ya", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.malnutrisi.ya },
    { key: "sk_mal_t", kelompok: "Lansia — SKILAS", label: "Malnutrisi — Tidak", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.malnutrisi.tidak },
    { key: "sk_pnd_y", kelompok: "Lansia — SKILAS", label: "Pendengaran — Ya", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.pendengaran.ya },
    { key: "sk_pnd_t", kelompok: "Lansia — SKILAS", label: "Pendengaran — Tidak", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.pendengaran.tidak },
    { key: "sk_png_y", kelompok: "Lansia — SKILAS", label: "Penglihatan — Ya", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.penglihatan.ya },
    { key: "sk_png_t", kelompok: "Lansia — SKILAS", label: "Penglihatan — Tidak", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.penglihatan.tidak },
    { key: "sk_dep_y", kelompok: "Lansia — SKILAS", label: "Depresi — Ya", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.depresi.ya },
    { key: "sk_dep_t", kelompok: "Lansia — SKILAS", label: "Depresi — Tidak", extract: (rep) => r(rep)?.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.depresi.tidak },
    { key: "edukasi", kelompok: "Edukasi & Rujukan", label: "Mendapatkan Edukasi", extract: (rep) => r(rep)?.jumlah_dewasa_lansia_yang_mendapatkan_edukasi },
    { key: "rujuk", kelompok: "Edukasi & Rujukan", label: "Dirujuk", extract: (rep) => r(rep)?.jumlah_dewasa_lansia_yang_dirujuk },
  ];
}

// ─── Komponen KPI & Skeleton ──────────────────────────────────────────────────

function KpiSkeleton({ isK3 }: { isK3: boolean }) {
  const count = isK3 ? 2 : 4;
  return (
    <div
      className={cn(
        "grid gap-3",
        isK3 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-2 xl:grid-cols-4",
      )}
    >
      {Array.from({ length: count }).map((_, idx) =>
        isK3 ? (
          <div
            key={idx}
            className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm animate-pulse space-y-2.5"
          >
            <div className="h-3 w-24 rounded bg-gray-200" />
            <div className="h-7 w-16 rounded bg-gray-200" />
            <div className="h-2.5 w-32 rounded bg-gray-100" />
          </div>
        ) : (
          <div
            key={idx}
            className="rounded-2xl border border-gray-100 bg-white px-1.5 sm:px-2 py-4 shadow-sm animate-pulse flex flex-col items-center justify-center text-center"
          >
            <div className="h-9 w-9 rounded-xl bg-gray-200 mb-2.5" />
            <div className="h-3.5 w-24 rounded bg-gray-200" />
            <div className="h-7 w-16 rounded bg-gray-200 mt-1.5" />
            <div className="h-2.5 w-28 rounded bg-gray-100 mt-1.5" />
          </div>
        ),
      )}
    </div>
  );
}

function TableSkeleton() {
  return (
    <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm space-y-3 animate-pulse">
      <div className="flex items-center justify-between">
        <div className="h-4 w-48 rounded bg-gray-200" />
        <div className="h-4 w-24 rounded bg-gray-100" />
      </div>
      <div className="space-y-2 pt-2">
        {Array.from({ length: 6 }).map((_, idx) => (
          <div key={idx} className="h-8 w-full rounded bg-gray-100" />
        ))}
      </div>
    </div>
  );
}

// ─── Props & Main Component ───────────────────────────────────────────────────

export interface LaporanContainerProps {
  title?: string;
  initialYears?: number[];
  initialCurrentYear?: number;
  initialAturanStatusUsia?: AturanStatusUsiaItem[];
}

export function LaporanContainer({
  title = "Laporan",
  initialYears,
  initialCurrentYear,
  initialAturanStatusUsia,
}: LaporanContainerProps) {
  const fallbackYear = initialCurrentYear ?? new Date().getFullYear();
  const normalizedInitialYears =
    initialYears && initialYears.length > 0 ? initialYears : [fallbackYear];

  // ── Aturan Status Usia Dinamis ──
  const [aturanStatusUsia, setAturanStatusUsia] = useState<
    AturanStatusUsiaItem[] | undefined
  >(initialAturanStatusUsia);
  const sasaranLaporanOptions = useMemo(
    () => getSasaranLaporanOptions(aturanStatusUsia),
    [aturanStatusUsia],
  );

  // ── Filter States (includeHistorical agar RT/RW historis snapshot tetap dapat difilter) ──
  const { wilayah: wilayahOptions } = useWilayahOptions({ includeHistorical: true });
  const [jenisFile, setJenisFile] = useState<JenisLaporan>("Tabel_Rekapitulasi");
  const [selectedSasaran, setSelectedSasaran] = useState<SasaranLaporanOption>(
    SASARAN_LAPORAN_OPTIONS[0]!,
  );
  const [rw, setRw] = useState<string>("SEMUA");
  const [rt, setRt] = useState<string>("");
  const [tahun, setTahun] = useState<number>(
    normalizedInitialYears.includes(fallbackYear)
      ? fallbackYear
      : normalizedInitialYears[0]!,
  );
  const [bulan, setBulan] = useState<string>("all");

  // ── Year List States ──
  const [availableYears, setAvailableYears] = useState<number[]>(normalizedInitialYears);
  const [isLoadingYears, setIsLoadingYears] = useState<boolean>(false);

  // ── Preview Data States ──
  const [monthlyReport, setMonthlyReport] = useState<HasilEngineLaporan | null>(null);
  const [yearlyReport, setYearlyReport] = useState<HasilEngineLaporanTahunan | null>(null);
  const [isLoadingPreview, setIsLoadingPreview] = useState<boolean>(true);
  const [previewError, setPreviewError] = useState<string | null>(null);

  // ── Register Local Search & Row Cap ──
  const [registerSearchQuery, setRegisterSearchQuery] = useState<string>("");
  const [registerVisibleCount, setRegisterVisibleCount] = useState<number>(
    REGISTER_PREVIEW_PAGE_SIZE,
  );
  const [selectedRowKey, setSelectedRowKey] = useState<string | null>(null);

  // ── Snapshot States ──
  const [isCheckingSnapshot, setIsCheckingSnapshot] = useState<boolean>(false);
  const [isSnapshotAvailable, setIsSnapshotAvailable] = useState<boolean | null>(null);
  const [isCreatingSnapshot, setIsCreatingSnapshot] = useState<boolean>(false);
  const [snapshotSuccessMessage, setSnapshotSuccessMessage] = useState<string | null>(null);
  const [isSnapshotMissingModalOpen, setIsSnapshotMissingModalOpen] = useState<boolean>(false);
  const [snapshotModalError, setSnapshotModalError] = useState<string | null>(null);

  // ── Download States ──
  const [isDownloading, setIsDownloading] = useState<boolean>(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [downloadStep, setDownloadStep] = useState<0 | 1 | 2 | 3>(0);

  // ── Sync Status States ──
  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [lastSyncTime, setLastSyncTime] = useState<string>("");
  const [refreshTick, setRefreshTick] = useState<number>(0);

  const progressIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const downloadStartTimeRef = useRef<number>(0);
  const isFirstYearsFetchRef = useRef<boolean>(Boolean(initialYears && initialYears.length > 0));
  const lastYearsKategoriRef = useRef<string>(SASARAN_LAPORAN_OPTIONS[0]!.kategori);

  const isMonthlyMode = jenisFile === "Tabel_Rekapitulasi" && bulan !== "all";
  const isK3 = selectedSasaran.kategori === "K3";

  const clearProgressTimer = useCallback(() => {
    if (progressIntervalRef.current !== null) {
      clearInterval(progressIntervalRef.current);
      progressIntervalRef.current = null;
    }
    setDownloadStep(0);
  }, []);

  const startProgressTimer = useCallback(() => {
    clearProgressTimer();
    downloadStartTimeRef.current = Date.now();
    setDownloadStep(1);
    progressIntervalRef.current = setInterval(() => {
      const elapsed = (Date.now() - downloadStartTimeRef.current) / 1000;
      if (elapsed >= 13) {
        setDownloadStep(3);
      } else if (elapsed >= 5) {
        setDownloadStep(2);
      } else {
        setDownloadStep(1);
      }
    }, 500);
  }, [clearProgressTimer]);

  // Bersihkan timer progres saat unmount & sinkronisasi status online/offline
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      clearProgressTimer();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [clearProgressTimer]);

  // ── Muat Daftar Tahun Dinamis per Kategori ──
  useEffect(() => {
    const kategoriChanged = lastYearsKategoriRef.current !== selectedSasaran.kategori;
    if (isFirstYearsFetchRef.current && refreshTick === 0 && !kategoriChanged) {
      isFirstYearsFetchRef.current = false;
      return;
    }
    isFirstYearsFetchRef.current = false;
    lastYearsKategoriRef.current = selectedSasaran.kategori;

    const controller = new AbortController();
    async function loadYears() {
      setIsLoadingYears(true);
      try {
        const res = await fetchClient(
          `/api/v1/laporan/years?kategori=${selectedSasaran.kategori}`,
          {
            cache: "no-store",
            retries: 1,
            timeoutMs: 12_000,
            signal: controller.signal,
            errorContext: "bidan/laporan-years",
          },
        );
        if (res.ok) {
          const data = await readJsonSafely<{ years?: number[] }>(res);
          const years = Array.isArray(data?.years) ? data.years : [];
          const firstYear = years[0];
          if (!controller.signal.aborted && firstYear !== undefined) {
            setAvailableYears(years);
            setTahun((prev) => (years.includes(prev) ? prev : firstYear));
          }
        }
      } catch (err) {
        if (isAbortError(err)) return;
        console.warn("[LaporanContainer] Gagal memuat daftar tahun:", err);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingYears(false);
        }
      }
    }

    loadYears();
    return () => controller.abort();
  }, [selectedSasaran.kategori, refreshTick]);

  // ── Daftar tahun descending ──
  const displayYears = useMemo(
    () =>
      Array.from(new Set([...availableYears, fallbackYear])).sort((a, b) => b - a),
    [availableYears, fallbackYear],
  );

  // ── Muat Status Snapshot (khusus mode bulanan) & Data Pratinjau dari Engine ──
  useEffect(() => {
    const controller = new AbortController();

    async function loadPreviewData() {
      setIsLoadingPreview(true);
      setPreviewError(null);

      try {
        if (isMonthlyMode) {
          // 1. Cek ketersediaan snapshot periode terlebih dahulu
          setIsCheckingSnapshot(true);
          setIsSnapshotAvailable(null);
          setYearlyReport(null);

          const snapParams = new URLSearchParams({
            bulan,
            tahun: String(tahun),
            rw,
          });
          if (rt) snapParams.set("rt", rt);
          const snapRes = await fetchClient(
            `/api/v1/laporan/snapshot?${snapParams.toString()}`,
            {
              cache: "no-store",
              retries: 1,
              timeoutMs: 12_000,
              signal: controller.signal,
              errorContext: "bidan/laporan-snapshot-check",
            },
          );

          if (!snapRes.ok) {
            const errJson = await readJsonSafely<{ error?: string; message?: string }>(snapRes);
            throw new Error(
              extractResponseErrorMessage(
                errJson,
                `Gagal memeriksa ketersediaan snapshot periode (Status ${snapRes.status}).`,
              ),
            );
          }

          const snapData = await readJsonSafely<{ tersedia?: boolean }>(snapRes);
          if (controller.signal.aborted) return;

          const tersedia = Boolean(snapData?.tersedia);
          setIsSnapshotAvailable(tersedia);
          setIsCheckingSnapshot(false);

          if (!tersedia) {
            setMonthlyReport(null);
            setIsOnline(true);
            setLastSyncTime(formatWibTime());
            setIsLoadingPreview(false);
            return;
          }

          // 2. Snapshot tersedia — ambil pratinjau langsung dari engine laporan
          const params = new URLSearchParams({
            kategori: selectedSasaran.kategori,
            output: selectedSasaran.id,
            rw,
            bulan,
            tahun: String(tahun),
          });
          if (rt) params.set("rt", rt);

          const repRes = await fetchClient(`/api/v1/laporan?${params.toString()}`, {
            cache: "no-store",
            retries: 1,
            timeoutMs: 30_000,
            signal: controller.signal,
            errorContext: "bidan/laporan-preview-bulanan",
          });

          if (!repRes.ok) {
            const errJson = await readJsonSafely<{ error?: string; message?: string }>(repRes);
            throw new Error(
              extractResponseErrorMessage(
                errJson,
                `Gagal memuat pratinjau laporan bulanan (Status ${repRes.status}).`,
              ),
            );
          }

          const repData = await readJsonSafely<
            HasilEngineLaporan & { aturan_status_usia?: AturanStatusUsiaItem[] }
          >(repRes);
          if (controller.signal.aborted) return;

          if (
            repData &&
            Array.isArray(repData.aturan_status_usia) &&
            repData.aturan_status_usia.length === 7
          ) {
            setAturanStatusUsia(repData.aturan_status_usia);
          }

          if (repData && repData.snapshot_tersedia === false) {
            setIsSnapshotAvailable(false);
            setMonthlyReport(repData);
          } else {
            setMonthlyReport(repData);
          }

          setIsOnline(true);
          setLastSyncTime(formatWibTime());
        } else {
          // Mode Tahunan atau Data Register — ambil dari /api/v1/laporan/tahunan
          setIsCheckingSnapshot(false);
          setIsSnapshotAvailable(null);
          setMonthlyReport(null);

          const params = new URLSearchParams({
            kategori: selectedSasaran.kategori,
            output: selectedSasaran.id,
            rw,
            tahun: String(tahun),
          });
          if (rt) params.set("rt", rt);

          const repRes = await fetchClient(`/api/v1/laporan/tahunan?${params.toString()}`, {
            cache: "no-store",
            retries: 1,
            timeoutMs: 60_000,
            signal: controller.signal,
            errorContext: "bidan/laporan-preview-tahunan",
          });

          if (!repRes.ok) {
            const errJson = await readJsonSafely<{ error?: string; message?: string }>(repRes);
            throw new Error(
              extractResponseErrorMessage(
                errJson,
                `Gagal memuat pratinjau laporan tahunan (Status ${repRes.status}).`,
              ),
            );
          }

          const repData = await readJsonSafely<
            HasilEngineLaporanTahunan & { aturan_status_usia?: AturanStatusUsiaItem[] }
          >(repRes);
          if (controller.signal.aborted) return;

          if (
            repData &&
            Array.isArray(repData.aturan_status_usia) &&
            repData.aturan_status_usia.length === 7
          ) {
            setAturanStatusUsia(repData.aturan_status_usia);
          }

          setYearlyReport(repData);
          setIsOnline(true);
          setLastSyncTime(formatWibTime());
        }
      } catch (err: unknown) {
        if (controller.signal.aborted || isAbortError(err)) return;
        setIsCheckingSnapshot(false);
        const msg = getFriendlyErrorMessage(
          err,
          "Gagal memuat pratinjau laporan dari server.",
          "bidan/laporan-preview",
        );
        setPreviewError(msg);
        if (typeof navigator !== "undefined" && navigator.onLine === false) {
          setIsOnline(false);
        }
      } finally {
        if (!controller.signal.aborted) {
          setIsCheckingSnapshot(false);
          setIsLoadingPreview(false);
        }
      }
    }

    loadPreviewData();

    return () => {
      controller.abort();
    };
  }, [
    isMonthlyMode,
    selectedSasaran.kategori,
    selectedSasaran.id,
    rw,
    rt,
    bulan,
    tahun,
    refreshTick,
  ]);

  // ── Handlers ──
  const handleSelectJenis = (nextJenis: JenisLaporan) => {
    setJenisFile(nextJenis);
    setDownloadError(null);
    setSnapshotSuccessMessage(null);
    if (nextJenis === "Data_Register") {
      setBulan("all");
      setRegisterSearchQuery("");
      setRegisterVisibleCount(REGISTER_PREVIEW_PAGE_SIZE);
    }
  };

  const handleSelectSasaran = (opt: SasaranLaporanOption) => {
    setSelectedSasaran(opt);
    setDownloadError(null);
    setSnapshotSuccessMessage(null);
    setRegisterSearchQuery("");
    setRegisterVisibleCount(REGISTER_PREVIEW_PAGE_SIZE);
  };

  const handleRwChange = (nextRw: string) => {
    setRw(nextRw);
    if (rt) {
      const validRts = buildRtFilterOptions(wilayahOptions, nextRw, {
        includeInactive: true,
      });
      if (!validRts.some((opt) => opt.value === rt)) {
        setRt("");
      }
    }
    setDownloadError(null);
    setSnapshotSuccessMessage(null);
    setRegisterVisibleCount(REGISTER_PREVIEW_PAGE_SIZE);
  };

  const handleRtChange = (nextRt: string) => {
    setRt(nextRt);
    setDownloadError(null);
    setSnapshotSuccessMessage(null);
    setRegisterVisibleCount(REGISTER_PREVIEW_PAGE_SIZE);
  };

  const handleTahunChange = (nextTahun: number) => {
    setTahun(nextTahun);
    setDownloadError(null);
    setSnapshotSuccessMessage(null);
    setRegisterVisibleCount(REGISTER_PREVIEW_PAGE_SIZE);
  };

  const handleBulanChange = (nextBulan: string) => {
    setBulan(nextBulan);
    setDownloadError(null);
    setSnapshotSuccessMessage(null);
  };

  const handleManualSync = useCallback(() => {
    setDownloadError(null);
    setSnapshotSuccessMessage(null);
    setRefreshTick((t) => t + 1);
  }, []);

  // ── Download File Excel (.xlsx) ──
  const executeDownload = useCallback(async () => {
    setIsDownloading(true);
    setDownloadError(null);
    startProgressTimer();

    try {
      const params = new URLSearchParams();
      params.set("jenis_file", jenisFile);
      params.set("kategori", selectedSasaran.kategori);
      params.set("output", selectedSasaran.id);
      params.set("rw", rw);
      if (rt) params.set("rt", rt);
      params.set("tahun", String(tahun));

      if (jenisFile === "Tabel_Rekapitulasi" && bulan !== "all") {
        params.set("bulan", bulan);
      }

      const response = await fetchClient(`/api/v1/laporan/export?${params.toString()}`, {
        retries: 1,
        timeoutMs: 60_000,
        errorContext: "bidan/laporan-export-download",
      });

      if (!response.ok) {
        const errJson = await readJsonSafely<{
          snapshot_tersedia?: boolean;
          error?: string;
          message?: string;
        }>(response);
        const isSnapshotMissing =
          errJson?.snapshot_tersedia === false ||
          errJson?.error?.includes("Snapshot periode") ||
          errJson?.error?.includes("belum tersedia") ||
          errJson?.message?.includes("Snapshot periode") ||
          errJson?.message?.includes("belum tersedia");

        if (isSnapshotMissing && bulan !== "all") {
          setIsSnapshotAvailable(false);
          setIsSnapshotMissingModalOpen(true);
          setDownloadError(null);
          return;
        }

        setDownloadError(
          extractResponseErrorMessage(
            errJson,
            `Gagal mengunduh file laporan (Status ${response.status}).`,
          ),
        );
        return;
      }

      const disposition = response.headers.get("Content-Disposition");
      let filename = generatePreviewFilename(
        jenisFile,
        selectedSasaran.id,
        rw,
        rt,
        bulan,
        tahun,
      );
      if (disposition && disposition.includes("filename=")) {
        const match = disposition.match(/filename="?([^"]+)"?/);
        if (match?.[1]) filename = match[1];
      }

      const blob = await response.blob();
      const blobUrl = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(blobUrl);
    } catch (err: unknown) {
      console.warn("[LaporanContainer] Download notice:", err);
      setDownloadError(
        getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat mengunduh laporan Excel.",
          "bidan/laporan-export-download",
        ),
      );
    } finally {
      clearProgressTimer();
      setIsDownloading(false);
    }
  }, [jenisFile, selectedSasaran, rw, rt, bulan, tahun, startProgressTimer, clearProgressTimer]);

  // ── Pembentukan Snapshot Mandiri Periode Historis ──
  const handleBentukSnapshot = useCallback(
    async (autoDownload = false) => {
      if (bulan === "all") return;
      const bulanNum = parseInt(bulan, 10);

      setIsCreatingSnapshot(true);
      setSnapshotModalError(null);
      setDownloadError(null);
      setSnapshotSuccessMessage(null);

      try {
        const res = await fetchClient("/api/v1/laporan/snapshot", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            bulan: bulanNum,
            tahun,
          }),
          retries: 0,
          timeoutMs: 45_000,
          errorContext: "bidan/laporan-snapshot-create",
        });

        const data = await readJsonSafely<{
          count?: number;
          error?: string;
          message?: string;
        }>(res);

        if (!res.ok) {
          const errorMsg = extractResponseErrorMessage(
            data,
            "Gagal membentuk snapshot periode.",
          );
          setSnapshotModalError(errorMsg);
          setDownloadError(errorMsg);
          return;
        }

        setIsSnapshotAvailable(true);
        setIsSnapshotMissingModalOpen(false);
        setSnapshotModalError(null);
        setSnapshotSuccessMessage(
          autoDownload
            ? `Snapshot periode ${NAMA_BULAN_MAP[bulan] || bulan} ${tahun} berhasil dibentuk (${data?.count ?? 0} data warga). Memulai unduhan laporan...`
            : `Snapshot periode ${NAMA_BULAN_MAP[bulan] || bulan} ${tahun} berhasil dibentuk (${data?.count ?? 0} data warga). Pratinjau telah dimuat ulang dan unduhan kini aktif.`,
        );

        // Muat ulang status snapshot & pratinjau
        setRefreshTick((t) => t + 1);

        if (autoDownload) {
          await executeDownload();
        }
      } catch (err: unknown) {
        console.warn("[LaporanContainer] Bentuk snapshot notice:", err);
        const msg = getFriendlyErrorMessage(
          err,
          "Terjadi kesalahan saat membentuk snapshot periode.",
          "bidan/laporan-snapshot-create",
        );
        setSnapshotModalError(msg);
        setDownloadError(msg);
      } finally {
        setIsCreatingSnapshot(false);
      }
    },
    [bulan, tahun, executeDownload],
  );

  // ── Komputasi Ringkasan KPI dari Data Backend (Tanpa Mengubah Aturan Bisnis) ──
  const kpiSummary = useMemo(() => {
    if (isMonthlyMode) {
      if (!monthlyReport || !monthlyReport.snapshot_tersedia) {
        return {
          hasData: false,
          isFuture: false,
          totalSasaran: 0,
          datang: null as number | null,
          tidakDatang: null as number | null,
          cakupanPersen: null as number | null,
          scopeCaption: "",
          breakdown: [] as Array<{ label: string; total: number }>,
        };
      }

      const totalSasaran = monthlyReport.agregasi.reduce(
        (acc, row) => acc + row.total_sasaran,
        0,
      );
      const breakdown = monthlyReport.agregasi.map((row) => ({
        label: row.sasaran_individu,
        total: row.total_sasaran,
      }));
      const periodeLabel = `${NAMA_BULAN_MAP[bulan] || bulan} ${tahun}`;
      const rwLabel = rw === "SEMUA" ? "Semua RW" : `RW ${rw}`;

      if (monthlyReport.is_masa_depan) {
        return {
          hasData: true,
          isFuture: true,
          totalSasaran,
          datang: null,
          tidakDatang: null,
          cakupanPersen: null,
          scopeCaption: `Periode ${periodeLabel} (${rwLabel}) merupakan periode masa depan — nilai kehadiran dikosongkan.`,
          breakdown,
        };
      }

      if (isK3) {
        return {
          hasData: true,
          isFuture: false,
          totalSasaran,
          datang: null,
          tidakDatang: null,
          cakupanPersen: null,
          scopeCaption: `Data snapshot periode ${periodeLabel} (${rwLabel}).`,
          breakdown,
        };
      }

      const datang = monthlyReport.agregasi.reduce(
        (acc, row) => acc + (row.jumlah_datang ?? 0),
        0,
      );
      const tidakDatang = monthlyReport.agregasi.reduce(
        (acc, row) => acc + (row.tidak_datang ?? 0),
        0,
      );
      const cakupanPersen =
        totalSasaran > 0 ? (datang / totalSasaran) * 100 : 0;

      return {
        hasData: true,
        isFuture: false,
        totalSasaran,
        datang,
        tidakDatang,
        cakupanPersen,
        scopeCaption: `Data snapshot periode ${periodeLabel} (${rwLabel}).`,
        breakdown,
      };
    }

    // Mode Tahunan atau Data Register — agregasi dari bulan yang snapshot_tersedia: true & bukan masa depan
    if (!yearlyReport) {
      return {
        hasData: false,
        isFuture: false,
        totalSasaran: 0,
        datang: null as number | null,
        tidakDatang: null as number | null,
        cakupanPersen: null as number | null,
        scopeCaption: "",
        breakdown: [] as Array<{ label: string; total: number }>,
      };
    }

    const validMonths = yearlyReport.hasil_per_bulan.filter(
      (entry): entry is Extract<HasilEngineLaporan, { snapshot_tersedia: true }> =>
        entry.snapshot_tersedia === true && !entry.is_masa_depan,
    );

    const rwLabel = rw === "SEMUA" ? "Semua RW" : `RW ${rw}`;

    if (validMonths.length === 0) {
      return {
        hasData: false,
        isFuture: false,
        totalSasaran: 0,
        datang: null,
        tidakDatang: null,
        cakupanPersen: null,
        scopeCaption: `Belum ada snapshot bulan aktif yang tersedia untuk tahun ${tahun} (${rwLabel}).`,
        breakdown: [],
      };
    }

    const monthLabels = validMonths.map(
      (m) => BULAN_KOLOM_LIST[m.parameter.bulan - 1] ?? `B${m.parameter.bulan}`,
    );

    const breakdownMap = new Map<string, number>();
    let totalSasaran = 0;
    let totalDatang = 0;
    let totalTidakDatang = 0;

    for (const m of validMonths) {
      for (const ag of m.agregasi) {
        totalSasaran += ag.total_sasaran;
        breakdownMap.set(
          ag.sasaran_individu,
          (breakdownMap.get(ag.sasaran_individu) ?? 0) + ag.total_sasaran,
        );
        if (!isK3) {
          totalDatang += ag.jumlah_datang ?? 0;
          totalTidakDatang += ag.tidak_datang ?? 0;
        }
      }
    }

    const breakdown = Array.from(breakdownMap.entries()).map(([label, total]) => ({
      label,
      total,
    }));

    const scopeCaption = `Akumulasi sasaran-bulan dari ${validMonths.length} bulan ber-snapshot aktif (${monthLabels.join(", ")}) tahun ${tahun} — ${rwLabel}. Bulan masa depan & bulan tanpa snapshot tidak diikutsertakan.`;

    if (isK3) {
      return {
        hasData: true,
        isFuture: false,
        totalSasaran,
        datang: null,
        tidakDatang: null,
        cakupanPersen: null,
        scopeCaption,
        breakdown,
      };
    }

    return {
      hasData: true,
      isFuture: false,
      totalSasaran,
      datang: totalDatang,
      tidakDatang: totalTidakDatang,
      cakupanPersen: totalSasaran > 0 ? (totalDatang / totalSasaran) * 100 : 0,
      scopeCaption,
      breakdown,
    };
  }, [isMonthlyMode, monthlyReport, yearlyReport, isK3, bulan, tahun, rw]);

  // ── Indikator Rekapitulasi ──
  const indicators = useMemo(
    () => getIndicatorsForOutput(selectedSasaran.id, aturanStatusUsia),
    [selectedSasaran.id, aturanStatusUsia],
  );

  const handleToggleRowHighlight = useCallback((rowKey: string) => {
    setSelectedRowKey((prev) => (prev === rowKey ? null : rowKey));
  }, []);

  // Reset baris yang ter-highlight ketika filter, jenis laporan, sasaran, atau pencarian berubah
  useEffect(() => {
    setSelectedRowKey(null);
  }, [jenisFile, selectedSasaran.id, rw, rt, tahun, bulan, registerSearchQuery]);

  // ── Baris Data Register dengan Pencarian Lokal ──
  const registerInfo = useMemo(() => {
    const reg: DataRegisterResult | undefined = yearlyReport?.data_register;
    if (!reg) {
      return null;
    }

    const q = registerSearchQuery.trim().toLowerCase();
    const filterByText = (fields: Array<string | undefined | null>) => {
      if (!q) return true;
      return fields.some((f) => (f ?? "").toLowerCase().includes(q));
    };

    if (reg.tipe === "Ibu Hamil/Nifas/Menyusui") {
      const total = reg.data.baris.length;
      const filtered = reg.data.baris.filter((row) =>
        filterByText([row.nama_ibu, row.nama_suami, row.nama_bayi]),
      );
      return {
        tipe: reg.tipe,
        total,
        filtered,
        ringkasan: reg.data.ringkasan,
      };
    }

    if (reg.tipe === "Bayi/Balita/Apras") {
      const total = reg.data.baris.length;
      const filtered = reg.data.baris.filter((row) =>
        filterByText([row.nama_bayi_balita_apras, row.nama_ibu, row.nama_ayah]),
      );
      return {
        tipe: reg.tipe,
        total,
        filtered,
        ringkasan: reg.data.ringkasan,
      };
    }

    if (reg.tipe === "Anak/Remaja") {
      const total = reg.data.baris.length;
      const filtered = reg.data.baris.filter((row) =>
        filterByText([row.nama_anak_remaja, row.nama_ibu, row.nama_ayah]),
      );
      return {
        tipe: reg.tipe,
        total,
        filtered,
        ringkasan: reg.data.ringkasan,
      };
    }

    const total = reg.data.baris.length;
    const filtered = reg.data.baris.filter((row) =>
      filterByText([row.nama_dewasa_lansia]),
    );
    return {
      tipe: reg.tipe,
      total,
      filtered,
      ringkasan: reg.data.ringkasan,
    };
  }, [yearlyReport, registerSearchQuery]);

  const rwLaporanOptions = useMemo(
    () =>
      buildRwFilterOptions(wilayahOptions, {
        allValue: "SEMUA",
        allLabel: "Semua RW",
        includeInactive: true,
      }),
    [wilayahOptions],
  );

  // Pastikan highlight direset jika barisnya sudah tidak ada pada daftar terbaru
  useEffect(() => {
    if (!selectedRowKey) return;
    if (selectedRowKey.startsWith("rekap-bulanan:")) {
      const key = selectedRowKey.slice("rekap-bulanan:".length);
      if (
        !monthlyReport?.snapshot_tersedia ||
        !indicators.some((ind) => ind.key === key)
      ) {
        setSelectedRowKey(null);
      }
      return;
    }
    if (selectedRowKey.startsWith("rekap-tahunan:")) {
      const key = selectedRowKey.slice("rekap-tahunan:".length);
      if (
        !yearlyReport ||
        yearlyReport.hasil_per_bulan.length !== 12 ||
        !indicators.some((ind) => ind.key === key)
      ) {
        setSelectedRowKey(null);
      }
      return;
    }
    if (selectedRowKey.startsWith("register:")) {
      const exists = Boolean(
        registerInfo?.filtered
          .slice(0, registerVisibleCount)
          .some(
            (row) =>
              `register:${registerInfo.tipe}-${row.warga_id}-${row.no}` ===
              selectedRowKey,
          ),
      );
      if (!exists) {
        setSelectedRowKey(null);
      }
    }
  }, [
    selectedRowKey,
    monthlyReport,
    yearlyReport,
    indicators,
    registerInfo,
    registerVisibleCount,
  ]);
  const rtLaporanOptions = useMemo(
    () =>
      buildRtFilterOptions(wilayahOptions, rw, {
        allValue: "",
        allLabel: "Semua RT",
        includeInactive: true,
      }),
    [wilayahOptions, rw],
  );

  // ── Label Dropdown Terpusat ──
  const selectedRwLabel =
    rwLaporanOptions.find((opt) => opt.value === rw)?.label ||
    (rw === "SEMUA" ? "Semua RW" : `RW ${rw}`);
  const selectedRtLabel =
    rtLaporanOptions.find((opt) => opt.value === rt)?.label ||
    (rt ? `RT ${rt}` : "Semua RT");
  const selectedBulanLabel =
    BULAN_LAPORAN_OPTIONS.find((opt) => opt.value === bulan)?.label ||
    "Semua Bulan (Tahunan)";

  const previewFilename = generatePreviewFilename(
    jenisFile,
    selectedSasaran.id,
    rw,
    rt,
    bulan,
    tahun,
  );

  const connectionText = isOnline
    ? "Terhubung dengan mesin laporan dan snapshot periode."
    : "Terputus — Periksa koneksi internet Anda.";

  const isDownloadBlockedBySnapshot =
    isMonthlyMode && isSnapshotAvailable === false;

  // ── Render Cell Bulan pada Data Register ──
  const renderRegisterMonthCell = (
    val: number | null | undefined,
    monthIndex1Based: number,
  ) => {
    const isFuture = isBulanMasaDepanWib(monthIndex1Based, tahun);
    if (isFuture && (val === null || val === undefined)) {
      return { text: "", isBlank: true };
    }
    if (val === null || val === undefined) {
      return { text: "", isBlank: true };
    }
    return { text: formatNumberId(val), isBlank: false };
  };

  useRegisterHeaderSync({
    buttonId: "btn-manual-sync-laporan",
    connectionText,
    isLoading: isLoadingPreview || isLoadingYears || isCheckingSnapshot,
    isOnline,
    lastSyncTime,
    onRefresh: handleManualSync,
  });

  return (
    <MenuPage title={title}>
      <div className="flex flex-col space-y-5">
        {/* ── Header Judul & Keterangan Ringkas ── */}
        <MenuHeaderCard
          icon={FileSpreadsheet}
          title="Laporan"
          description="Pratinjau tabel rekapitulasi, data register 12 bulan, dan unduh laporan resmi Posyandu dalam format Excel."
        />

        {/* ── 1. Pemilih Jenis Laporan ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.tabs)}
          className="op-reveal grid grid-cols-1 sm:grid-cols-2 gap-3"
          role="tablist"
          aria-label="Pilih jenis laporan"
        >
          <button
            type="button"
            id="btn-jenis-tabel-rekapitulasi"
            role="tab"
            aria-selected={jenisFile === "Tabel_Rekapitulasi"}
            onClick={() => handleSelectJenis("Tabel_Rekapitulasi")}
            className={cn(
              "flex items-center justify-between rounded-2xl border-2 p-4 text-left transition-all duration-200 cursor-pointer",
              jenisFile === "Tabel_Rekapitulasi"
                ? "border-green-600 bg-green-50/70 ring-2 ring-green-500/15 shadow-sm"
                : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/30",
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors",
                  jenisFile === "Tabel_Rekapitulasi"
                    ? "bg-green-600 text-white"
                    : "bg-gray-100 text-gray-600",
                )}
              >
                <FileSpreadsheet className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="block text-sm font-semibold text-gray-900">
                  Tabel Rekapitulasi
                </span>
                <span className="block text-xs text-gray-500 mt-0.5 truncate">
                  Ringkasan indikator bulanan atau tahunan (Jan–Des)
                </span>
              </div>
            </div>
            {jenisFile === "Tabel_Rekapitulasi" && (
              <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 ml-2" />
            )}
          </button>

          <button
            type="button"
            id="btn-jenis-data-register"
            role="tab"
            aria-selected={jenisFile === "Data_Register"}
            onClick={() => handleSelectJenis("Data_Register")}
            className={cn(
              "flex items-center justify-between rounded-2xl border-2 p-4 text-left transition-all duration-200 cursor-pointer",
              jenisFile === "Data_Register"
                ? "border-green-600 bg-green-50/70 ring-2 ring-green-500/15 shadow-sm"
                : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/30",
            )}
          >
            <div className="flex items-center gap-3 min-w-0">
              <div
                className={cn(
                  "flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-colors",
                  jenisFile === "Data_Register"
                    ? "bg-green-600 text-white"
                    : "bg-gray-100 text-gray-600",
                )}
              >
                <FileText className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <span className="block text-sm font-semibold text-gray-900">
                  Data Register
                </span>
                <span className="block text-xs text-gray-500 mt-0.5 truncate">
                  Daftar kunjungan per individu otomatis 12 bulan (Jan–Des)
                </span>
              </div>
            </div>
            {jenisFile === "Data_Register" && (
              <CheckCircle2 className="h-5 w-5 text-green-600 shrink-0 ml-2" />
            )}
          </button>
        </div>

        {/* ── 2. Pemilih Grup Sasaran (4 Kartu Responsif, Tanpa Slider) ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.statsBase)}
          className="op-reveal grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3"
          role="radiogroup"
          aria-label="Pilih grup sasaran laporan"
        >
          {sasaranLaporanOptions.map((opt) => {
            const isSelected = selectedSasaran.id === opt.id;
            const IconComponent = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                id={`btn-laporan-sasaran-${opt.slug.replace(/\s+/g, "-")}`}
                role="radio"
                aria-checked={isSelected}
                onClick={() => handleSelectSasaran(opt)}
                className={cn(
                  "w-full flex items-center justify-between gap-2 rounded-2xl border-2 px-3.5 py-3 min-h-[60px] text-left transition-all duration-200 cursor-pointer",
                  isSelected
                    ? "border-green-600 bg-green-50/70 ring-2 ring-green-500/15 shadow-sm"
                    : "border-gray-200 bg-white hover:border-green-300 hover:bg-green-50/30",
                )}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div
                    className={cn(
                      "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl transition-colors",
                      isSelected
                        ? "bg-green-600 text-white"
                        : "bg-gray-100 text-gray-600",
                    )}
                  >
                    <IconComponent className="h-4 w-4" />
                  </div>
                  <span className="text-xs font-semibold text-gray-900 leading-snug">
                    {opt.label}
                  </span>
                </div>
                {isSelected && (
                  <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
                )}
              </button>
            );
          })}
        </div>

        {/* ── 3. Panel Filter, Ringkasan Nama File & Tombol Unduh Excel ── */}
        <div
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className="op-reveal flex flex-col space-y-4 rounded-2xl bg-white p-4 border border-gray-100/90 shadow-sm"
        >
          {/* Baris Atas: Ringkasan Nama File + Tombol Unduh Excel */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
            <div className="flex-1 min-w-0 rounded-xl border border-gray-200 bg-gray-50/80 px-3.5 py-2.5 space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-gray-700">
                  <Layers className="h-3.5 w-3.5 text-green-600 shrink-0" />
                  <span>Nama File Keluaran:</span>
                </span>
                <span className="font-mono text-[11px] text-gray-500 bg-white border border-gray-200 rounded-md px-2 py-0.5">
                  Format .xlsx (1 Lembar)
                </span>
              </div>
              <p
                id="laporan-preview-filename"
                className="font-mono text-xs text-gray-900 font-semibold break-all"
              >
                {previewFilename}
              </p>
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                <span className="inline-flex items-center rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-gray-700 border border-gray-200">
                  {jenisFile === "Tabel_Rekapitulasi"
                    ? "Tabel Rekapitulasi"
                    : "Data Register"}
                </span>
                <span className="inline-flex items-center rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-gray-700 border border-gray-200">
                  {selectedSasaran.label}
                </span>
                <span className="inline-flex items-center rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-gray-700 border border-gray-200">
                  {selectedRwLabel}
                </span>
                {rt && (
                  <span className="inline-flex items-center rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-gray-700 border border-gray-200">
                    {selectedRtLabel}
                  </span>
                )}
                <span className="inline-flex items-center rounded-md bg-white px-2 py-0.5 text-[10px] font-medium text-gray-700 border border-gray-200">
                  {jenisFile === "Tabel_Rekapitulasi" && bulan !== "all"
                    ? `${NAMA_BULAN_MAP[bulan]} ${tahun}`
                    : `Semua Bulan ${tahun}`}
                </span>
              </div>
            </div>

            <div className="flex items-center shrink-0">
              <Button
                type="button"
                id="btn-laporan-unduh-excel"
                variant="default"
                size="sm"
                onClick={executeDownload}
                disabled={
                  isDownloading ||
                  isCreatingSnapshot ||
                  isCheckingSnapshot ||
                  isDownloadBlockedBySnapshot
                }
                className="flex items-center justify-center gap-2 shadow-sm whitespace-nowrap w-full lg:w-auto lg:min-w-[196px] h-10 px-5"
              >
                {isDownloading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {downloadStep === 3
                        ? "3/3 Menyusun berkas"
                        : downloadStep === 2
                          ? "2/3 Mengolah Data"
                          : "1/3 Menghubungkan"}
                    </span>
                  </>
                ) : isCreatingSnapshot ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Membentuk Snapshot...</span>
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 stroke-[2]" />
                    <span>Unduh Excel (.xlsx)</span>
                  </>
                )}
              </Button>
            </div>
          </div>

          {/* Baris Bawah: Filter Resmi (4 Kolom untuk Tabel Rekapitulasi, 3 Kolom untuk Data Register) */}
          <div
            className={cn(
              "grid gap-2.5 pt-2 border-t border-gray-100",
              jenisFile === "Tabel_Rekapitulasi"
                ? "grid-cols-2 lg:grid-cols-4"
                : "grid-cols-1 sm:grid-cols-3",
            )}
          >
            {/* 1. Wilayah RW */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="laporan-dropdown-rw"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Wilayah RW</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    rw !== "SEMUA" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedRwLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                    rw !== "SEMUA" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="laporan-dropdown-rw"
                  value={rw}
                  aria-label="Filter wilayah RW laporan"
                  onChange={(e) => handleRwChange(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rwLaporanOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Wilayah RT (Berjenjang mengikuti Wilayah RW, memuat RT historis snapshot) */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="laporan-dropdown-rt"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <MapPin className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Wilayah RT</span>
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                    rt !== "" &&
                      "border-green-200 bg-green-50/20 text-green-800 font-medium",
                  )}
                >
                  <span className="truncate">{selectedRtLabel}</span>
                </div>
                <ChevronDown
                  className={cn(
                    "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                    rt !== "" ? "text-green-700" : "text-gray-400",
                  )}
                />
                <select
                  id="laporan-dropdown-rt"
                  value={rt}
                  aria-label="Filter wilayah RT laporan"
                  onChange={(e) => handleRtChange(e.target.value)}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {rtLaporanOptions.map((opt) => (
                    <option
                      key={opt.value}
                      value={opt.value}
                      className="text-center font-roboto text-xs"
                    >
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 2. Tahun Pelaporan */}
            <div className="flex flex-col space-y-1 min-w-0">
              <label
                htmlFor="laporan-dropdown-tahun"
                className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
              >
                <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                <span>Tahun Pelaporan</span>
                {isLoadingYears && (
                  <Loader2 className="h-3 w-3 animate-spin text-green-600 shrink-0" />
                )}
              </label>
              <div className="group relative w-full min-w-0">
                <div
                  className={cn(
                    "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                    "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                  )}
                >
                  <span className="truncate">{tahun}</span>
                </div>
                <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 text-gray-400 z-10" />
                <select
                  id="laporan-dropdown-tahun"
                  value={tahun}
                  aria-label="Filter tahun pelaporan"
                  onChange={(e) => handleTahunChange(parseInt(e.target.value, 10))}
                  style={{
                    fontFamily: "var(--font-roboto), Roboto, sans-serif",
                    fontSize: "12px",
                  }}
                  className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                >
                  {displayYears.map((y) => (
                    <option
                      key={y}
                      value={y}
                      className="text-center font-roboto text-xs"
                    >
                      {y}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* 3. Bulan Pelaporan (hanya untuk Tabel Rekapitulasi) */}
            {jenisFile === "Tabel_Rekapitulasi" && (
              <div className="flex flex-col space-y-1 min-w-0">
                <label
                  htmlFor="laporan-dropdown-bulan"
                  className="text-xs font-medium text-gray-500 flex items-center justify-center gap-1.5 text-center w-full"
                >
                  <Calendar className="h-3.5 w-3.5 text-gray-400 shrink-0" />
                  <span>Bulan Pelaporan</span>
                </label>
                <div className="group relative w-full min-w-0">
                  <div
                    className={cn(
                      "flex items-center justify-center h-9 w-full rounded-lg border border-gray-200 bg-white px-7 text-xs font-roboto font-medium text-gray-800 text-center pointer-events-none transition-all duration-200 ease-in-out",
                      "group-focus-within:border-green-500 group-focus-within:ring-2 group-focus-within:ring-green-500/20",
                      bulan !== "all" &&
                        "border-green-200 bg-green-50/20 text-green-800 font-medium",
                    )}
                  >
                    <span className="truncate">{selectedBulanLabel}</span>
                  </div>
                  <ChevronDown
                    className={cn(
                      "pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 shrink-0 z-10",
                      bulan !== "all" ? "text-green-700" : "text-gray-400",
                    )}
                  />
                  <select
                    id="laporan-dropdown-bulan"
                    value={bulan}
                    aria-label="Filter bulan pelaporan"
                    onChange={(e) => handleBulanChange(e.target.value)}
                    style={{
                      fontFamily: "var(--font-roboto), Roboto, sans-serif",
                      fontSize: "12px",
                    }}
                    className="filter-select-options absolute inset-0 w-full h-full opacity-0 cursor-pointer rounded-lg focus:outline-none font-roboto text-xs"
                  >
                    {BULAN_LAPORAN_OPTIONS.map((opt) => (
                      <option
                        key={opt.value}
                        value={opt.value}
                        className="text-center font-roboto text-xs"
                      >
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* ── Catatan Error Unduhan ── */}
          {downloadError && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 animate-in fade-in duration-200"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-500 mt-0.5" />
                <div>
                  <p className="font-semibold text-red-800">Gagal Mengunduh Laporan</p>
                  <p className="text-red-700 mt-0.5 leading-relaxed">{downloadError}</p>
                </div>
              </div>
            </div>
          )}

          {/* ── Catatan Sukses Pembentukan Snapshot ── */}
          {snapshotSuccessMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800 animate-in fade-in duration-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <p className="font-medium">{snapshotSuccessMessage}</p>
            </div>
          )}

          {/* ── Status Snapshot (Khusus Mode Bulanan) ── */}
          {isMonthlyMode && isCheckingSnapshot && (
            <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 px-3.5 py-2.5 text-xs text-gray-600">
              <Loader2 className="h-4 w-4 animate-spin text-green-600 shrink-0" />
              <span>Memeriksa ketersediaan snapshot periode {NAMA_BULAN_MAP[bulan]} {tahun}...</span>
            </div>
          )}

          {isMonthlyMode && !isCheckingSnapshot && isSnapshotAvailable === true && (
            <div
              id="banner-snapshot-tersedia"
              className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50/80 px-3.5 py-2.5 text-xs text-emerald-800"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
              <span className="font-medium">
                Snapshot periode {NAMA_BULAN_MAP[bulan]} {tahun} ({selectedRwLabel}) tersedia dan siap digunakan.
              </span>
            </div>
          )}

          {isMonthlyMode && !isCheckingSnapshot && isSnapshotAvailable === false && (
            <div
              id="banner-snapshot-belum-tersedia"
              className="rounded-xl border border-amber-200 bg-amber-50/90 p-3.5 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-in fade-in duration-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
                <div>
                  <span className="font-semibold text-amber-900 block">
                    Data belum tersedia
                  </span>
                  <p className="text-[11px] text-amber-800 mt-0.5 leading-relaxed">
                    Snapshot sasaran untuk periode{" "}
                    <strong>
                      {NAMA_BULAN_MAP[bulan]} {tahun}
                    </strong>{" "}
                    belum terbentuk. Sistem tidak menggunakan data master warga saat ini sebagai pengganti demi menjaga integritas historis.
                  </p>
                </div>
              </div>
              <Button
                type="button"
                id="btn-bentuk-snapshot-periode-ini"
                size="sm"
                onClick={() => handleBentukSnapshot(false)}
                disabled={isCreatingSnapshot || isDownloading}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-medium text-xs h-9 px-4 flex items-center justify-center gap-1.5 shadow-sm shrink-0"
              >
                {isCreatingSnapshot ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>Membentuk Snapshot...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="h-3.5 w-3.5" />
                    <span>Bentuk Snapshot Periode Ini</span>
                  </>
                )}
              </Button>
            </div>
          )}
        </div>

        {/* ── 4. Kartu KPI Ringkasan (Adaptif K2 vs K3) ── */}
        <section
          aria-label="Ringkasan KPI Laporan"
          style={revealStyle(OP_REVEAL_DELAY.controls)}
          className="op-reveal space-y-2.5"
        >
          {isLoadingPreview ? (
            <KpiSkeleton isK3={isK3} />
          ) : previewError ? (
            <div className="rounded-2xl border border-red-200 bg-red-50/80 p-4 text-xs text-red-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertCircle className="h-4 w-4 shrink-0 text-red-600 mt-0.5" />
                <div>
                  <p className="font-semibold text-red-900">Gagal memuat pratinjau laporan</p>
                  <p className="mt-0.5 leading-relaxed">{previewError}</p>
                </div>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleManualSync}
                className="shrink-0 bg-white border-red-200 text-red-700 hover:bg-red-50"
              >
                Coba Lagi
              </Button>
            </div>
          ) : isDownloadBlockedBySnapshot ? (
            <div className="rounded-2xl border border-dashed border-amber-200 bg-amber-50/40 p-5 text-center text-xs text-amber-800">
              KPI ringkasan akan tampil setelah snapshot periode{" "}
              <strong>
                {NAMA_BULAN_MAP[bulan]} {tahun}
              </strong>{" "}
              dibentuk.
            </div>
          ) : isK3 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-gray-100 bg-white p-4 shadow-sm flex items-start justify-between gap-3">
                <div className="space-y-1 min-w-0">
                  <p className="text-xs font-medium text-gray-500">
                    Total Sasaran {!isMonthlyMode ? "(Akumulasi)" : ""}
                  </p>
                  <p className="text-2xl font-bold text-gray-900 tracking-tight">
                    {kpiSummary.hasData ? formatNumberId(kpiSummary.totalSasaran) : "—"}
                  </p>
                  {kpiSummary.breakdown.length > 0 && (
                    <p className="text-[11px] text-gray-500">
                      {kpiSummary.breakdown
                        .map((b) => `${b.label}: ${formatNumberId(b.total)}`)
                        .join(" • ")}
                    </p>
                  )}
                </div>
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700 border border-green-100">
                  <Users className="h-5 w-5" />
                </div>
              </div>

              <div className="rounded-2xl border border-blue-100 bg-blue-50/60 p-4 flex items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-blue-600 border border-blue-200">
                  <Info className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <p className="text-xs font-semibold text-blue-900">
                    Ketentuan Laporan Kluster 3 (Dewasa / Lansia)
                  </p>
                  <p className="text-xs text-blue-800 leading-relaxed">
                    Metrik <strong>Datang / Tidak Datang</strong> dan persentase kehadiran tidak berlaku untuk laporan K3 sesuai aturan engine laporan resmi.
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
              <div className="flex flex-col items-center justify-center text-center h-full rounded-2xl border border-gray-100 bg-white px-1.5 sm:px-2 py-4 shadow-sm">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gray-100 text-gray-700 mb-2.5">
                  <Users className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-gray-500 text-center leading-snug">
                  Total Sasaran {!isMonthlyMode ? "(Akumulasi)" : ""}
                </p>
                <p className="text-2xl font-bold text-gray-900 tracking-tight text-center mt-1">
                  {kpiSummary.hasData ? formatNumberId(kpiSummary.totalSasaran) : "—"}
                </p>
                {kpiSummary.breakdown.length > 0 && (
                  <p className="text-[8px] sm:text-[9px] leading-tight text-gray-500 text-center whitespace-nowrap tracking-[-0.02em] sm:tracking-[-0.01em] mt-1">
                    {kpiSummary.breakdown
                      .map((b) => `${b.label}: ${formatNumberId(b.total)}`)
                      .join(" • ")}
                  </p>
                )}
              </div>

              <div className="flex flex-col items-center justify-center text-center h-full rounded-2xl border border-emerald-100 bg-white px-1.5 sm:px-2 py-4 shadow-sm">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 mb-2.5">
                  <UserCheck className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-emerald-700 text-center leading-snug">
                  Datang
                </p>
                <p className="text-2xl font-bold text-emerald-700 tracking-tight text-center mt-1">
                  {!kpiSummary.hasData || kpiSummary.isFuture || kpiSummary.datang === null
                    ? "—"
                    : formatNumberId(kpiSummary.datang)}
                </p>
                <p className="text-[8px] sm:text-[9px] leading-tight text-gray-500 text-center whitespace-nowrap tracking-[-0.02em] sm:tracking-[-0.01em] mt-1">
                  {kpiSummary.isFuture ? "Periode masa depan" : "Kunjungan unik"}
                </p>
              </div>

              <div className="flex flex-col items-center justify-center text-center h-full rounded-2xl border border-amber-100 bg-white px-1.5 sm:px-2 py-4 shadow-sm">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-700 mb-2.5">
                  <UserX className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-amber-700 text-center leading-snug">
                  Tidak Datang
                </p>
                <p className="text-2xl font-bold text-amber-700 tracking-tight text-center mt-1">
                  {!kpiSummary.hasData || kpiSummary.isFuture || kpiSummary.tidakDatang === null
                    ? "—"
                    : formatNumberId(kpiSummary.tidakDatang)}
                </p>
                <p className="text-[8px] sm:text-[9px] leading-tight text-gray-500 text-center whitespace-nowrap tracking-[-0.02em] sm:tracking-[-0.01em] mt-1">
                  {kpiSummary.isFuture ? "Periode masa depan" : "Total sasaran − datang"}
                </p>
              </div>

              <div className="flex flex-col items-center justify-center text-center h-full rounded-2xl border border-green-100 bg-white px-1.5 sm:px-2 py-4 shadow-sm">
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-green-50 text-green-700 mb-2.5">
                  <Percent className="h-4 w-4" />
                </div>
                <p className="text-xs font-medium text-green-700 text-center leading-snug">
                  Cakupan Hadir (%)
                </p>
                <p className="text-2xl font-bold text-green-700 tracking-tight text-center mt-1">
                  {!kpiSummary.hasData || kpiSummary.isFuture || kpiSummary.cakupanPersen === null
                    ? "—"
                    : formatPercentId(kpiSummary.cakupanPersen)}
                </p>
                <p className="text-[8px] sm:text-[9px] leading-tight text-gray-500 text-center whitespace-nowrap tracking-[-0.02em] sm:tracking-[-0.01em] mt-1">
                  {kpiSummary.isFuture ? "Periode masa depan" : "Rasio datang / sasaran"}
                </p>
              </div>
            </div>
          )}

          {!isLoadingPreview && !previewError && !isDownloadBlockedBySnapshot && kpiSummary.scopeCaption && (
            <p className="text-[11px] text-gray-500 px-1 flex items-start gap-1.5">
              <Info className="h-3.5 w-3.5 shrink-0 text-gray-400 mt-0.5" />
              <span>{kpiSummary.scopeCaption}</span>
            </p>
          )}
        </section>

        {/* ── 5. Tabel Pratinjau (Tabel Rekapitulasi & Data Register) ── */}
        <section
          aria-label="Tabel pratinjau laporan"
          style={revealStyle(OP_REVEAL_DELAY.content)}
          className="op-reveal"
        >
          {isLoadingPreview ? (
            <TableSkeleton />
          ) : previewError ? null : isDownloadBlockedBySnapshot ? (
            <div className="rounded-2xl border border-dashed border-gray-200 bg-white p-8 text-center space-y-2 shadow-sm">
              <Table2 className="h-8 w-8 mx-auto text-gray-300" />
              <p className="text-sm font-semibold text-gray-800">
                Pratinjau belum dapat ditampilkan
              </p>
              <p className="text-xs text-gray-500 max-w-md mx-auto leading-relaxed">
                Silakan klik tombol <strong>&ldquo;Bentuk Snapshot Periode Ini&rdquo;</strong> pada banner peringatan di atas untuk membentuk snapshot periode {NAMA_BULAN_MAP[bulan]} {tahun} dan menampilkan tabel rekapitulasi.
              </p>
            </div>
          ) : jenisFile === "Tabel_Rekapitulasi" && isMonthlyMode ? (
            /* ── Pratinjau Tabel Rekapitulasi Bulanan ── */
            <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
                <div className="flex items-center gap-2">
                  <Table2 className="h-4 w-4 text-green-600 shrink-0" />
                  <h2 className="text-sm font-semibold text-gray-900">
                    Pratinjau Tabel Rekapitulasi — {selectedSasaran.label}
                  </h2>
                </div>
                <span className="text-[11px] font-medium text-gray-500">
                  {NAMA_BULAN_MAP[bulan]} {tahun} • {selectedRwLabel}
                </span>
              </div>

              {monthlyReport && monthlyReport.snapshot_tersedia ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                      <tr>
                        <th className="py-2.5 px-4 font-semibold whitespace-nowrap w-56">
                          Kelompok
                        </th>
                        <th className="py-2.5 px-4 font-semibold">Indikator</th>
                        <th className="py-2.5 px-4 font-semibold text-center whitespace-nowrap w-32">
                          {NAMA_BULAN_MAP[bulan]} {tahun}
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {indicators.map((ind) => {
                        const cell = formatNilaiCell(
                          ind.extract(monthlyReport),
                          "numerik",
                        );
                        const rowKey = `rekap-bulanan:${ind.key}`;
                        const isRowSelected = selectedRowKey === rowKey;
                        return (
                          <tr
                            key={ind.key}
                            onClick={() => handleToggleRowHighlight(rowKey)}
                            data-row-selected={isRowSelected ? "true" : undefined}
                            className={cn(
                              "cursor-pointer transition-colors",
                              isRowSelected
                                ? "bg-green-100/80 hover:bg-green-100/80"
                                : "hover:bg-green-50/50",
                            )}
                          >
                            <td className="py-2.5 px-4 text-gray-500 font-medium whitespace-nowrap">
                              {ind.kelompok}
                            </td>
                            <td className="py-2.5 px-4 text-gray-800">{ind.label}</td>
                            <td className="py-2.5 px-4 text-center font-semibold text-gray-900 tabular-nums">
                              {cell.isBlank ? "" : cell.text}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="p-8 text-center text-xs text-gray-500">
                  Belum ada data rekapitulasi yang tersedia untuk periode ini.
                </div>
              )}
            </div>
          ) : jenisFile === "Tabel_Rekapitulasi" && !isMonthlyMode ? (
            /* ── Pratinjau Tabel Rekapitulasi Tahunan (Jan–Des) ── */
            <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-100 px-4 py-3">
                <div className="flex items-center gap-2 min-w-0">
                  <Table2 className="h-4 w-4 text-green-600 shrink-0" />
                  <h2 className="text-sm font-semibold text-gray-900">
                    Pratinjau Matriks Tahunan — {selectedSasaran.label}
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-gray-500">
                  <span>
                    Jan–Des {tahun} • {selectedRwLabel}
                  </span>
                  {yearlyReport && yearlyReport.hasil_per_bulan.length === 12 && (
                    <span className="text-gray-600 whitespace-nowrap">
                      ← Geser kanan/kiri →
                    </span>
                  )}
                </div>
              </div>

              {yearlyReport && yearlyReport.hasil_per_bulan.length === 12 ? (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                        <tr>
                          <th className="py-2.5 px-3 sm:px-4 font-semibold min-w-[180px] max-w-[200px] sm:min-w-[260px] sm:max-w-none border-r border-gray-200">
                            Kelompok / Indikator
                          </th>
                          {BULAN_KOLOM_LIST.map((blnLabel, idx) => {
                            const entry = yearlyReport.hasil_per_bulan[idx];
                            const monthNum = idx + 1;
                            const isFuture =
                              (entry?.snapshot_tersedia && entry.is_masa_depan) ||
                              (!entry?.snapshot_tersedia && isBulanMasaDepanWib(monthNum, tahun));
                            const missingSnap = !entry?.snapshot_tersedia && !isFuture;

                            return (
                              <th
                                key={blnLabel}
                                title={
                                  isFuture
                                    ? `${blnLabel} ${tahun}: Bulan masa depan (kosong)`
                                    : missingSnap
                                      ? `${blnLabel} ${tahun}: Snapshot belum tersedia`
                                      : `${blnLabel} ${tahun}: Snapshot tersedia`
                                }
                                className="py-2.5 px-2.5 font-semibold text-center whitespace-nowrap min-w-[58px]"
                              >
                                <span className="block">{blnLabel}</span>
                                <span
                                  className={cn(
                                    "mt-1 mx-auto block h-1.5 w-1.5 rounded-full",
                                    isFuture
                                      ? "bg-gray-200"
                                      : missingSnap
                                        ? "bg-amber-400"
                                        : "bg-emerald-500",
                                  )}
                                />
                              </th>
                            );
                          })}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {indicators.map((ind) => {
                          const rowKey = `rekap-tahunan:${ind.key}`;
                          const isRowSelected = selectedRowKey === rowKey;
                          return (
                            <tr
                              key={ind.key}
                              onClick={() => handleToggleRowHighlight(rowKey)}
                              data-row-selected={isRowSelected ? "true" : undefined}
                              className={cn(
                                "group cursor-pointer transition-colors",
                                isRowSelected
                                  ? "bg-green-100/80 hover:bg-green-100/80"
                                  : "hover:bg-green-50/50",
                              )}
                            >
                              <td className="py-2.5 px-3 sm:px-4 min-w-[180px] max-w-[200px] sm:min-w-[260px] sm:max-w-none border-r border-gray-200">
                                <span className="block text-[10px] font-medium text-gray-400">
                                  {ind.kelompok}
                                </span>
                                <span className="block text-xs text-gray-800 font-medium">
                                  {ind.label}
                                </span>
                              </td>
                              {yearlyReport.hasil_per_bulan.map((entry, idx) => {
                                const monthNum = idx + 1;
                                if (!entry.snapshot_tersedia) {
                                  const isFuture = isBulanMasaDepanWib(monthNum, tahun);
                                  return (
                                    <td
                                      key={monthNum}
                                      title={
                                        isFuture
                                          ? "Bulan masa depan"
                                          : "Snapshot periode belum tersedia"
                                      }
                                      className={cn(
                                        "py-2.5 px-2.5 text-center tabular-nums",
                                        isFuture
                                          ? !isRowSelected &&
                                              "bg-gray-50/40 group-hover:bg-transparent"
                                          : "text-amber-600",
                                      )}
                                    >
                                      {isFuture ? "" : "-"}
                                    </td>
                                  );
                                }

                                if (entry.is_masa_depan) {
                                  return (
                                    <td
                                      key={monthNum}
                                      title="Bulan masa depan"
                                      className={cn(
                                        "py-2.5 px-2.5 text-center",
                                        !isRowSelected &&
                                          "bg-gray-50/40 group-hover:bg-transparent",
                                      )}
                                    />
                                  );
                                }

                                const cell = formatNilaiCell(
                                  ind.extract(entry),
                                  "numerik",
                                );
                                return (
                                  <td
                                    key={monthNum}
                                    className="py-2.5 px-2.5 text-center text-gray-900 font-medium tabular-nums"
                                  >
                                    {cell.isBlank ? "" : cell.text}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="flex flex-wrap items-center gap-4 border-t border-gray-100 bg-gray-50/60 px-4 py-2.5 text-[11px] text-gray-500">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-emerald-500" />
                      Snapshot tersedia (0 = nihil aktif)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-amber-400" />
                      Snapshot belum tersedia (-)
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <span className="h-2 w-2 rounded-full bg-gray-200" />
                      Bulan masa depan (kosong)
                    </span>
                  </div>
                </>
              ) : (
                <div className="p-8 text-center text-xs text-gray-500">
                  Belum ada data rekapitulasi tahunan untuk tahun {tahun}.
                </div>
              )}
            </div>
          ) : (
            /* ── Pratinjau Data Register (Tahunan Jan–Des) ── */
            <div className="rounded-2xl border border-gray-100 bg-white shadow-sm overflow-hidden">
              <div className="flex flex-col gap-3 border-b border-gray-100 px-4 py-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <FileText className="h-4 w-4 text-green-600 shrink-0" />
                    <h2 className="text-sm font-semibold text-gray-900">
                      Pratinjau Data Register — {selectedSasaran.label}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-medium text-gray-500">
                    <span>
                      Tahun {tahun} • {selectedRwLabel}
                      {registerInfo ? ` • ${formatNumberId(registerInfo.total)} baris` : ""}
                    </span>
                    {registerInfo && registerInfo.total > 0 && (
                      <span className="text-gray-600 whitespace-nowrap">
                        ← Geser kanan/kiri →
                      </span>
                    )}
                  </div>
                </div>

                {/* Pencarian Lokal Khusus Pratinjau */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="relative w-full sm:max-w-sm">
                    <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                    <input
                      id="laporan-register-search"
                      type="search"
                      value={registerSearchQuery}
                      onChange={(e) => {
                        setRegisterSearchQuery(e.target.value);
                        setRegisterVisibleCount(REGISTER_PREVIEW_PAGE_SIZE);
                      }}
                      placeholder="Saring nama pada pratinjau layar..."
                      className="h-9 w-full rounded-lg border border-gray-200 bg-white pl-9 pr-8 text-xs text-gray-800 placeholder:text-gray-400 focus:border-green-500 focus:outline-none focus:ring-2 focus:ring-green-500/20 [&::-webkit-search-cancel-button]:hidden"
                    />
                    {registerSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setRegisterSearchQuery("");
                          setRegisterVisibleCount(REGISTER_PREVIEW_PAGE_SIZE);
                        }}
                        aria-label="Hapus filter pencarian pratinjau"
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 leading-relaxed">
                    Pencarian lokal hanya menyaring pratinjau di layar dan{" "}
                    <strong>tidak memengaruhi</strong> isi file Excel yang diunduh.
                  </p>
                </div>
              </div>

              {registerInfo && registerInfo.total > 0 ? (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-gray-50 text-gray-600 border-b border-gray-200">
                        <tr>
                          <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap w-12">
                            No
                          </th>
                          {registerInfo.tipe === "Ibu Hamil/Nifas/Menyusui" && (
                            <>
                              <th className="py-2.5 px-3 font-semibold min-w-[170px]">
                                Nama Ibu
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                                Nama Suami
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[140px]">
                                Nama Bayi
                              </th>
                            </>
                          )}
                          {registerInfo.tipe === "Bayi/Balita/Apras" && (
                            <>
                              <th className="py-2.5 px-3 font-semibold min-w-[170px]">
                                Nama Bayi/Balita/Apras
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                                L/P
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                                Tgl Lahir
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[130px]">
                                Nama Ibu
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[130px]">
                                Nama Ayah
                              </th>
                            </>
                          )}
                          {registerInfo.tipe === "Anak/Remaja" && (
                            <>
                              <th className="py-2.5 px-3 font-semibold min-w-[170px]">
                                Nama Anak/Remaja
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                                L/P
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                                Tgl Lahir
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[130px]">
                                Nama Ibu
                              </th>
                              <th className="py-2.5 px-3 font-semibold min-w-[130px]">
                                Nama Ayah
                              </th>
                            </>
                          )}
                          {registerInfo.tipe === "Dewasa/Lansia" && (
                            <>
                              <th className="py-2.5 px-3 font-semibold min-w-[190px]">
                                Nama Dewasa/Lansia
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                                L/P
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-center whitespace-nowrap">
                                Tgl Lahir
                              </th>
                            </>
                          )}
                          {BULAN_KOLOM_LIST.map((bln) => (
                            <th
                              key={bln}
                              className="py-2.5 px-2 font-semibold text-center whitespace-nowrap min-w-[46px]"
                            >
                              {bln}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {registerInfo.filtered.length === 0 ? (
                          <tr>
                            <td
                              colSpan={18}
                              className="py-8 text-center text-xs text-gray-500"
                            >
                              Tidak ada baris pratinjau yang cocok dengan pencarian &ldquo;
                              {registerSearchQuery}&rdquo;.
                            </td>
                          </tr>
                        ) : (
                          registerInfo.filtered
                            .slice(0, registerVisibleCount)
                            .map((row) => {
                              const rowKey = `register:${registerInfo.tipe}-${row.warga_id}-${row.no}`;
                              const isRowSelected = selectedRowKey === rowKey;
                              return (
                              <tr
                                key={`${registerInfo.tipe}-${row.warga_id}-${row.no}`}
                                onClick={() => handleToggleRowHighlight(rowKey)}
                                data-row-selected={isRowSelected ? "true" : undefined}
                                className={cn(
                                  "group cursor-pointer transition-colors",
                                  isRowSelected
                                    ? "bg-green-100/80 hover:bg-green-100/80"
                                    : "hover:bg-green-50/50",
                                )}
                              >
                                <td className="py-2 px-3 text-center text-gray-500 tabular-nums">
                                  {row.no}
                                </td>
                                {registerInfo.tipe === "Ibu Hamil/Nifas/Menyusui" &&
                                  "nama_ibu" in row &&
                                  "nama_suami" in row && (
                                    <>
                                      <td className="py-2 px-3 font-medium text-gray-900">
                                        {row.nama_ibu}
                                      </td>
                                      <td className="py-2 px-3 text-gray-600">
                                        {row.nama_suami}
                                      </td>
                                      <td className="py-2 px-3 text-gray-600">
                                        {row.nama_bayi}
                                      </td>
                                    </>
                                  )}
                                {registerInfo.tipe === "Bayi/Balita/Apras" &&
                                  "nama_bayi_balita_apras" in row && (
                                    <>
                                      <td className="py-2 px-3 font-medium text-gray-900">
                                        {row.nama_bayi_balita_apras}
                                      </td>
                                      <td className="py-2 px-3 text-center text-gray-600">
                                        {row.jenis_kelamin}
                                      </td>
                                      <td className="py-2 px-3 text-center text-gray-600 whitespace-nowrap tabular-nums">
                                        {formatTanggalLahirSingkat(row.tanggal_lahir)}
                                      </td>
                                      <td className="py-2 px-3 text-gray-600">
                                        {row.nama_ibu}
                                      </td>
                                      <td className="py-2 px-3 text-gray-600">
                                        {row.nama_ayah}
                                      </td>
                                    </>
                                  )}
                                {registerInfo.tipe === "Anak/Remaja" &&
                                  "nama_anak_remaja" in row && (
                                    <>
                                      <td className="py-2 px-3 font-medium text-gray-900">
                                        {row.nama_anak_remaja}
                                      </td>
                                      <td className="py-2 px-3 text-center text-gray-600">
                                        {row.jenis_kelamin}
                                      </td>
                                      <td className="py-2 px-3 text-center text-gray-600 whitespace-nowrap tabular-nums">
                                        {formatTanggalLahirSingkat(row.tanggal_lahir)}
                                      </td>
                                      <td className="py-2 px-3 text-gray-600">
                                        {row.nama_ibu}
                                      </td>
                                      <td className="py-2 px-3 text-gray-600">
                                        {row.nama_ayah}
                                      </td>
                                    </>
                                  )}
                                {registerInfo.tipe === "Dewasa/Lansia" &&
                                  "nama_dewasa_lansia" in row && (
                                    <>
                                      <td className="py-2 px-3 font-medium text-gray-900">
                                        {row.nama_dewasa_lansia}
                                      </td>
                                      <td className="py-2 px-3 text-center text-gray-600">
                                        {row.jenis_kelamin}
                                      </td>
                                      <td className="py-2 px-3 text-center text-gray-600 whitespace-nowrap tabular-nums">
                                        {formatTanggalLahirSingkat(row.tanggal_lahir)}
                                      </td>
                                    </>
                                  )}
                                {BULAN_KOLOM_LIST.map((bln, idx) => {
                                  const cell = renderRegisterMonthCell(
                                    row.kunjungan_bulanan[bln],
                                    idx + 1,
                                  );
                                  return (
                                    <td
                                      key={bln}
                                      className={cn(
                                        "py-2 px-2 text-center tabular-nums",
                                        cell.isBlank
                                          ? !isRowSelected &&
                                              "bg-gray-50/40 group-hover:bg-transparent"
                                          : "text-gray-800",
                                      )}
                                    >
                                      {cell.isBlank ? "" : cell.text}
                                    </td>
                                  );
                                })}
                              </tr>
                              );
                            })
                        )}
                      </tbody>
                      <tfoot className="bg-gray-50 border-t-2 border-gray-200 font-semibold text-gray-800">
                        <tr>
                          <td
                            colSpan={
                              registerInfo.tipe === "Ibu Hamil/Nifas/Menyusui" ||
                              registerInfo.tipe === "Dewasa/Lansia"
                                ? 4
                                : 6
                            }
                            className="py-2.5 px-3 text-center"
                          >
                            Jumlah Kunjungan
                          </td>
                          {BULAN_KOLOM_LIST.map((bln, idx) => {
                            const cell = renderRegisterMonthCell(
                              registerInfo.ringkasan.jumlah_kunjungan[bln],
                              idx + 1,
                            );
                            return (
                              <td
                                key={bln}
                                className="py-2.5 px-2 text-center tabular-nums"
                              >
                                {cell.isBlank ? "" : cell.text}
                              </td>
                            );
                          })}
                        </tr>
                        <tr className="border-t border-gray-200">
                          <td
                            colSpan={
                              registerInfo.tipe === "Ibu Hamil/Nifas/Menyusui" ||
                              registerInfo.tipe === "Dewasa/Lansia"
                                ? 4
                                : 6
                            }
                            className="py-2.5 px-3 text-center"
                          >
                            Jumlah Sasaran
                          </td>
                          {BULAN_KOLOM_LIST.map((bln, idx) => {
                            const cell = renderRegisterMonthCell(
                              registerInfo.ringkasan.jumlah_sasaran[bln],
                              idx + 1,
                            );
                            return (
                              <td
                                key={bln}
                                className="py-2.5 px-2 text-center tabular-nums"
                              >
                                {cell.isBlank ? "" : cell.text}
                              </td>
                            );
                          })}
                        </tr>
                      </tfoot>
                    </table>
                  </div>

                  {/* Footer Informasi Jumlah Baris & Muat Lebih Banyak */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-gray-100 bg-gray-50/60 px-4 py-2.5 text-[11px] text-gray-600">
                    <span>
                      Menampilkan{" "}
                      <strong>
                        {formatNumberId(
                          Math.min(registerVisibleCount, registerInfo.filtered.length),
                        )}
                      </strong>{" "}
                      dari{" "}
                      <strong>{formatNumberId(registerInfo.filtered.length)}</strong>{" "}
                      baris
                      {registerSearchQuery.trim()
                        ? ` (tersaring dari ${formatNumberId(registerInfo.total)} total)`
                        : ""}
                      . File Excel memuat keseluruhan{" "}
                      <strong>{formatNumberId(registerInfo.total)}</strong> data tahunan.
                    </span>

                    {registerInfo.filtered.length > registerVisibleCount && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setRegisterVisibleCount(
                            (prev) => prev + REGISTER_PREVIEW_PAGE_SIZE,
                          )
                        }
                        className="h-7 px-3 text-[11px]"
                      >
                        Tampilkan +{REGISTER_PREVIEW_PAGE_SIZE} baris lagi
                      </Button>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-8 text-center space-y-1.5 text-xs text-gray-500">
                  <p className="font-medium text-gray-700">
                    Belum ada baris Data Register untuk tahun {tahun} ({selectedRwLabel}).
                  </p>
                  <p>
                    Data Register akan terisi otomatis setelah snapshot sasaran atau kunjungan tercatat pada periode terkait.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      </div>

      {/* Modal Konfirmasi Pembentukan Snapshot saat Unduhan Mendapati snapshot_tersedia: false */}
      <ModalSnapshotBelumTersedia
        isOpen={isSnapshotMissingModalOpen}
        onClose={() => {
          setIsSnapshotMissingModalOpen(false);
          setSnapshotModalError(null);
        }}
        onBentukSnapshot={() => handleBentukSnapshot(true)}
        isCreatingSnapshot={isCreatingSnapshot}
        bulan={bulan}
        tahun={tahun}
        rw={rw}
        errorMessage={snapshotModalError}
      />
    </MenuPage>
  );
}
