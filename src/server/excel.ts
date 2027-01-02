/**
 * Engine Ekspor Excel — Single Source of Truth Presenter Excel (.xlsx)
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Mengimplementasikan §8 dan §17 Dokumen Sumber 05.md:
 *   §8.1  — Format File (.xlsx) dan Penamaan Baku:
 *           <Jenis_File_Laporan>_<Sasaran>_RW_<NomorRW>_<Bulan>_<Tahun>.xlsx
 *   §8.2  — Identitas Dokumen:
 *           - Judul utama dinamis (dengan pemisah '/')
 *           - Subjudul: Posyandu Sida Mukti
 *           - Keterangan alamat: Majasari, Bukateja, Purbalingga, 53382
 *           - Nomor RW dinamis
 *           - Logo Posyandu & Logo Pemkab ditempatkan simetris di sudut kiri & kanan atas
 *   §8.3  — Struktur Header dan Styling:
 *           - Struktur bertingkat/tier
 *           - Backend/library Excel menerapkan auto-merge berdasarkan depth data dari backend
 *           - Header tingkat 1–3 styling: background light grey, bold, center, wrap text
 *   §17   — Persyaratan Implementasi Excel:
 *           - Nested/bertingkat header (tier)
 *           - Auto-merge berdasarkan depth backend (tidak statis)
 *           - Styling header tingkat 1–3
 *           - Cell blank untuk periode future
 *           - Cell 0 untuk agregasi numerik nihil pada periode aktif/terlewati
 *           - Cell - untuk teks/keterangan yang belum terisi pada periode aktif/terlewati
 *           - Hierarki kolom yang telah ditentukan untuk setiap sasaran
 */

import "server-only";
import fs from "node:fs";
import path from "node:path";
import ExcelJS from "exceljs";
import { neutralizeSpreadsheetFormula, sanitizeHeaderFilename } from "@/lib/security";
import {
  NAMA_FILE_SASARAN,
  NAMA_OUTPUT_LAPORAN,
  type BulanKolom,
  type HasilEngineLaporan,
  type HasilEngineLaporanTahunan,
  type NamaFileSasaran,
  type NamaOutputLaporan,
  type NilaiLaporan,
  type RekapitulasiAnakRemaja,
  type RekapitulasiBayiBalitaApras,
  type RekapitulasiDewasaLansia,
  type RekapitulasiIbuHamilNifasMenyusui,
  type BarisRegisterIbuHamilNifasMenyusui,
  type BarisRegisterBayiBalitaApras,
  type BarisRegisterAnakRemaja,
  type BarisRegisterDewasaLansia,
  type RingkasanRegisterBulanan,
  isSemuaRw,
} from "./laporan";
import {
  buildStatusUsiaLabels,
  getAmbangUsia,
  type AturanStatusUsiaItem,
} from "@/lib/status-usia-config";

// ─── §8.1 — Mapping Nama Bulan Bahasa Indonesia ─────────────────────────────

export const NAMA_BULAN_INDONESIA: Record<number, string> = {
  1: "Januari",
  2: "Februari",
  3: "Maret",
  4: "April",
  5: "Mei",
  6: "Juni",
  7: "Juli",
  8: "Agustus",
  9: "September",
  10: "Oktober",
  11: "November",
  12: "Desember",
};

export type JenisFileLaporan = "Tabel_Rekapitulasi" | "Data_Register";

import { normalizeRtFilterValue } from "@/lib/wilayah-config";

export interface ParameterPenamaanFile {
  jenis_file: JenisFileLaporan;
  sasaran: NamaFileSasaran | string;
  rw: string;
  rt?: string;
  bulan: number | string;
  tahun: number;
}

/**
 * §8.1 — Format File dan Penamaan Baku:
 * <Jenis_File_Laporan>_<Sasaran>_RW_<NomorRW>[_RT_<NomorRT>]_<Bulan>_<Tahun>.xlsx
 */
export function formatNamaFileExcel(params: ParameterPenamaanFile): string {
  const { jenis_file, sasaran, rw, rt, bulan, tahun } = params;

  // Normalisasi nomor RW (mendukung Semua RW dan padding 2 digit)
  let rwPart = "";
  if (isSemuaRw(rw)) {
    rwPart = "Semua_RW";
  } else {
    const nomorRwPadded = rw.trim().padStart(2, "0");
    rwPart = `RW_${nomorRwPadded}`;
  }
  const rtCode = normalizeRtFilterValue(rt);
  const rtPart = rtCode ? `_RT_${rtCode}` : "";

  // Normalisasi bulan
  let bulanStr = "";
  if (typeof bulan === "number") {
    bulanStr = NAMA_BULAN_INDONESIA[bulan] || `Bulan_${bulan}`;
  } else {
    bulanStr = bulan.trim();
  }

  // Sanitasi sasaran dan seluruh komponen nama file untuk keamanan header Content-Disposition
  const sasaranClean = sanitizeHeaderFilename(sasaran.replace(/\//g, "-"), "Laporan", 60);
  const bulanClean = sanitizeHeaderFilename(bulanStr, "Bulan", 20);
  const rwClean = sanitizeHeaderFilename(rwPart, "RW", 20);
  const rtClean = rtPart ? `_${sanitizeHeaderFilename(rtPart, "", 16)}` : "";
  const tahunClean = sanitizeHeaderFilename(String(tahun), "Tahun", 10);

  return `${jenis_file}_${sasaranClean}_${rwClean}${rtClean}_${bulanClean}_${tahunClean}.xlsx`;
}

/**
 * Normalisasi nama file sasaran dari NamaOutputLaporan
 */
export function resolveNamaFileSasaran(
  output: NamaOutputLaporan | string,
): NamaFileSasaran {
  switch (output) {
    case NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI:
      return NAMA_FILE_SASARAN.IBU_HAMIL_NIFAS_MENYUSUI;
    case NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS:
      return NAMA_FILE_SASARAN.BAYI_BALITA_APRAS;
    case NAMA_OUTPUT_LAPORAN.ANAK_REMAJA:
      return NAMA_FILE_SASARAN.ANAK_REMAJA;
    case NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA:
      return NAMA_FILE_SASARAN.DEWASA_LANSIA;
    default:
      return output.replace(/\//g, "-") as NamaFileSasaran;
  }
}

// ─── §8.2 — Konstanta Identitas Dokumen ──────────────────────────────────────

export const IDENTITAS_DOKUMEN = {
  SUBJUDUL: "Posyandu Sida Mukti",
  ALAMAT: "Majasari, Bukateja, Purbalingga, 53382",
} as const;

// ─── §8.3 & §17 — Struktur Data Tree Kolom & Auto-Merge ──────────────────────

export interface KolomTree<TRow = unknown> {
  header: string;
  children?: KolomTree<TRow>[];
  width?: number;
  getValue?(row: TRow, isMasaDepan: boolean): unknown;
  align?: "left" | "center" | "right";
}

/**
 * Menghitung kedalaman maksimum (maxDepth) dari sebuah pohon kolom (§17.1 & §17.2).
 * Auto-merge tidak menggunakan nilai statis, melainkan depth dinamis dari backend.
 */
export function hitungKedalamanTree<TRow = unknown>(nodes: KolomTree<TRow>[]): number {
  let max = 1;
  for (const node of nodes) {
    if (node.children && node.children.length > 0) {
      const childDepth = 1 + hitungKedalamanTree(node.children);
      if (childDepth > max) max = childDepth;
    }
  }
  return max;
}

/**
 * Menghitung jumlah kolom leaf (colSpan) di bawah suatu node
 */
export function hitungColSpan<TRow = unknown>(node: KolomTree<TRow>): number {
  if (!node.children || node.children.length === 0) {
    return 1;
  }
  return node.children.reduce((acc, child) => acc + hitungColSpan(child), 0);
}

/**
 * Mengumpulkan seluruh leaf columns dari tree untuk rendering sel data
 */
export function ambilLeafColumns<TRow>(nodes: KolomTree<TRow>[]): KolomTree<TRow>[] {
  const leaves: KolomTree<TRow>[] = [];
  function traverse(node: KolomTree<TRow>) {
    if (!node.children || node.children.length === 0) {
      leaves.push(node);
    } else {
      for (const child of node.children) {
        traverse(child);
      }
    }
  }
  for (const node of nodes) {
    traverse(node);
  }
  return leaves;
}

// ─── §8.3 poin 5 & §17.1 — Styling Header ────────────────────────────────────

export const STYLES = {
  headerFill: {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFEFEFEF" }, // Light grey
  } as ExcelJS.Fill,
  headerFont: {
    name: "Calibri",
    size: 10,
    bold: true,
    color: { argb: "FF000000" },
  } as Partial<ExcelJS.Font>,
  headerAlignment: {
    vertical: "middle",
    horizontal: "center",
    wrapText: true,
  } as Partial<ExcelJS.Alignment>,
  thinBorder: {
    top: { style: "thin", color: { argb: "FFBFBFBF" } },
    left: { style: "thin", color: { argb: "FFBFBFBF" } },
    bottom: { style: "thin", color: { argb: "FFBFBFBF" } },
    right: { style: "thin", color: { argb: "FFBFBFBF" } },
  } as Partial<ExcelJS.Borders>,
  summaryFill: {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FFF2F2F2" },
  } as ExcelJS.Fill,
  summaryFont: {
    name: "Calibri",
    size: 10,
    bold: true,
    color: { argb: "FF000000" },
  } as Partial<ExcelJS.Font>,
};

/**
 * Terapkan styling otomatis pada sel header tingkat 1–3 (§8.3 poin 4-5)
 */
export function styleHeaderCell(cell: ExcelJS.Cell): void {
  cell.fill = STYLES.headerFill;
  cell.font = STYLES.headerFont;
  cell.alignment = STYLES.headerAlignment;
  cell.border = STYLES.thinBorder;
}

/**
 * Evaluasi nilai sel berdasarkan aturan §17.1, §6.1, §6.2:
 * - Periode masa depan (isMasaDepan = true): cell blank (null)
 * - Periode aktif / terlewati:
 *     - numerik nihil -> 0
 *     - teks/keterangan belum terisi -> "-"
 */
export function resolveCellValue(
  nilai: NilaiLaporan<unknown> | number | string | null | undefined,
  isMasaDepan: boolean,
  tipe: "numerik" | "teks" = "numerik",
): string | number | null {
  if (isMasaDepan) {
    return null; // blank
  }

  if (nilai === null || nilai === undefined) {
    return tipe === "numerik" ? 0 : "-";
  }

  // Jika merupakan object (NilaiLaporan { tipe, nilai } atau legacy { status, nilai })
  if (typeof nilai === "object" && nilai !== null) {
    const obj = nilai as Record<string, unknown>;

    // Format standar NilaiLaporan dari server/laporan.ts (§6.1)
    if ("tipe" in obj) {
      if (obj.tipe === "blank") return null;
      if (obj.tipe === "nihil_aktif") return tipe === "numerik" ? 0 : "-";
      if (obj.tipe === "data") {
        return resolveCellValue(obj.nilai as NilaiLaporan<unknown> | number | string | null | undefined, false, tipe);
      }
    }

    // Format legacy / test mock { status, nilai }
    if ("status" in obj) {
      if (obj.status === "blank") return null;
      if (obj.status === "nihil") return tipe === "numerik" ? 0 : "-";
      if (obj.status === "kosong") return "-";
      if (obj.status === "ada") {
        return resolveCellValue(obj.nilai as NilaiLaporan<unknown> | number | string | null | undefined, false, tipe);
      }
    }

    // Generic object wrapper dengan field "nilai"
    if ("nilai" in obj) {
      return resolveCellValue(obj.nilai as NilaiLaporan<unknown> | number | string | null | undefined, false, tipe);
    }
  }

  // Jika string
  if (typeof nilai === "string") {
    const trimmed = nilai.trim();
    if (trimmed === "null" || trimmed === "undefined") {
      return tipe === "numerik" ? 0 : "-";
    }
    // Jika stringified JSON object
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          return resolveCellValue(parsed, isMasaDepan, tipe);
        }
      } catch {
        // Bukan JSON, lanjut
      }
    }
    if (tipe === "numerik") {
      if (trimmed === "") return 0;
      const parsedNum = Number(trimmed);
      if (!isNaN(parsedNum)) return parsedNum;
    } else {
      if (trimmed === "") return "-";
    }
    return trimmed;
  }

  // Jika number
  if (typeof nilai === "number") {
    return isNaN(nilai) ? (tipe === "numerik" ? 0 : "-") : nilai;
  }

  return tipe === "numerik" ? 0 : "-";
}

/**
 * Sanitasi nilai akhir yang akan diset ke sel Excel untuk mencegah
 * tercetaknya objek atau string null/undefined ke file Excel.
 */
export function cleanCellValue(val: unknown): string | number | boolean | Date | null {
  if (val === null || val === undefined) return null;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed === "null" || trimmed === "undefined") {
      return null;
    }
    if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (parsed && typeof parsed === "object") {
          return cleanCellValue(resolveCellValue(parsed, false));
        }
      } catch {
        // bukan JSON
      }
    }
    return neutralizeSpreadsheetFormula(val);
  }
  if (typeof val === "object") {
    return neutralizeSpreadsheetFormula(resolveCellValue(val as NilaiLaporan<unknown>, false));
  }
  return val as string | number | boolean | Date;
}

// ─── §8.2 — Helper Membaca Aset Logo ────────────────────────────────────────

export function cariDanBacaLogo(namaFile: string): Buffer | null {
  const safeBaseName = path.basename(namaFile);
  if (!safeBaseName || safeBaseName !== namaFile || !/\.(png|jpe?g)$/i.test(safeBaseName)) {
    return null;
  }

  const baseDirs = [
    path.resolve(process.cwd(), "public", "images"),
    path.resolve(process.cwd(), "_All"),
  ];

  for (const baseDir of baseDirs) {
    const resolvedPath = path.resolve(baseDir, safeBaseName);
    if (!resolvedPath.startsWith(baseDir + path.sep)) {
      continue;
    }
    if (fs.existsSync(resolvedPath)) {
      try {
        return fs.readFileSync(resolvedPath);
      } catch {
        // abaikan error baca file jika terkunci
      }
    }
  }
  return null;
}

// ─── Rendering Identitas Dokumen & Auto-Merge Header ke Worksheet ─────────────

export interface RenderHeaderOptions {
  worksheet: ExcelJS.Worksheet;
  workbook: ExcelJS.Workbook;
  judulUtama: string;
  nomorRw: string;
  nomorRt?: string;
  kolomTree: KolomTree[];
  totalColumns: number;
}

export function renderIdentitasDanHeader(options: RenderHeaderOptions): {
  headerStartRow: number;
  maxDepth: number;
  dataStartRow: number;
} {
  const {
    worksheet,
    workbook,
    judulUtama,
    nomorRw,
    nomorRt,
    kolomTree,
    totalColumns,
  } = options;

  // 1. Identitas Dokumen (Rows 1–4)
  // Row 1: Judul Utama Dinamis
  const rowJudul = worksheet.getRow(1);
  rowJudul.height = 24;
  worksheet.mergeCells(1, 2, 1, Math.max(2, totalColumns - 1));
  const cellJudul = worksheet.getCell(1, 2);
  cellJudul.value = judulUtama.toUpperCase();
  cellJudul.font = { name: "Calibri", size: 14, bold: true };
  cellJudul.alignment = { horizontal: "center", vertical: "middle" };

  // Row 2: Subjudul (Posyandu Sida Mukti)
  const rowSubjudul = worksheet.getRow(2);
  rowSubjudul.height = 18;
  worksheet.mergeCells(2, 2, 2, Math.max(2, totalColumns - 1));
  const cellSubjudul = worksheet.getCell(2, 2);
  cellSubjudul.value = IDENTITAS_DOKUMEN.SUBJUDUL;
  cellSubjudul.font = { name: "Calibri", size: 12, bold: true };
  cellSubjudul.alignment = { horizontal: "center", vertical: "middle" };

  // Row 3: Alamat (Majasari, Bukateja, Purbalingga, 53382)
  const rowAlamat = worksheet.getRow(3);
  rowAlamat.height = 16;
  worksheet.mergeCells(3, 2, 3, Math.max(2, totalColumns - 1));
  const cellAlamat = worksheet.getCell(3, 2);
  cellAlamat.value = IDENTITAS_DOKUMEN.ALAMAT;
  cellAlamat.font = { name: "Calibri", size: 10 };
  cellAlamat.alignment = { horizontal: "center", vertical: "middle" };

  // Row 4: Nomor RW (dan RT bila dipilih spesifik) Dinamis
  const rowRw = worksheet.getRow(4);
  rowRw.height = 16;
  worksheet.mergeCells(4, 2, 4, Math.max(2, totalColumns - 1));
  const cellRw = worksheet.getCell(4, 2);
  const rwText = isSemuaRw(nomorRw) ? "Semua RW" : `RW ${nomorRw.trim().padStart(2, "0")}`;
  const rtCodeHeader = normalizeRtFilterValue(nomorRt);
  cellRw.value = rtCodeHeader ? `${rwText} • RT ${rtCodeHeader}` : rwText;
  cellRw.font = { name: "Calibri", size: 10, bold: true };
  cellRw.alignment = { horizontal: "center", vertical: "middle" };

  // Row 5: Spacer Row
  worksheet.getRow(5).height = 10;

  // 2. Penyisipan Logo Simetris Kiri & Kanan (§8.2 poin 5-6)
  const bufPemkab = cariDanBacaLogo("logo_pemkab.png");
  const bufPosyandu = cariDanBacaLogo("logo_posyandu.png");

  if (bufPemkab) {
    const imgPemkabId = workbook.addImage({
      buffer: bufPemkab as unknown as ExcelJS.Buffer,
      extension: "png",
    });
    worksheet.addImage(imgPemkabId, {
      tl: { col: 0.1, row: 0.1 },
      ext: { width: 62, height: 62 },
    });
  }

  if (bufPosyandu) {
    const imgPosyanduId = workbook.addImage({
      buffer: bufPosyandu as unknown as ExcelJS.Buffer,
      extension: "png",
    });
    const colRight = Math.max(1, totalColumns - 1);
    worksheet.addImage(imgPosyanduId, {
      tl: { col: colRight + 0.1, row: 0.1 },
      ext: { width: 62, height: 62 },
    });
  }

  // 3. Header Bertingkat (Tier) dengan Auto-Merge Berdasarkan Depth Backend (§8.3, §17)
  const headerStartRow = 6;
  const maxDepth = hitungKedalamanTree(kolomTree);

  // Set tinggi baris header
  for (let r = 0; r < maxDepth; r++) {
    worksheet.getRow(headerStartRow + r).height = 26;
  }

  let currentCol = 1;

  function renderNode(node: KolomTree, level: number, colStart: number) {
    const colSpan = hitungColSpan(node);
    const row = headerStartRow + level - 1;

    // Nilai sel
    const cell = worksheet.getCell(row, colStart);
    cell.value = node.header;

    if (node.children && node.children.length > 0) {
      // Node bercabang: merge horizontal sepanjang colSpan
      if (colSpan > 1) {
        worksheet.mergeCells(row, colStart, row, colStart + colSpan - 1);
      }
      // Style seluruh sel dalam merge range
      for (let c = colStart; c < colStart + colSpan; c++) {
        styleHeaderCell(worksheet.getCell(row, c));
      }

      let childCol = colStart;
      for (const child of node.children) {
        renderNode(child, level + 1, childCol);
        childCol += hitungColSpan(child);
      }
    } else {
      // Leaf node: merge vertikal dari level saat ini hingga maxDepth
      const endRow = headerStartRow + maxDepth - 1;
      if (endRow > row) {
        worksheet.mergeCells(row, colStart, endRow, colStart);
      }
      // Style seluruh sel dalam merge range vertikal
      for (let r = row; r <= endRow; r++) {
        styleHeaderCell(worksheet.getCell(r, colStart));
      }
    }
  }

  for (const node of kolomTree) {
    renderNode(node, 1, currentCol);
    currentCol += hitungColSpan(node);
  }

  // Atur lebar kolom berdasarkan leaf columns
  const leaves = ambilLeafColumns(kolomTree);
  leaves.forEach((leaf, idx) => {
    const colNumber = idx + 1;
    const col = worksheet.getColumn(colNumber);
    col.width = leaf.width || 14;
  });

  const dataStartRow = headerStartRow + maxDepth;
  return { headerStartRow, maxDepth, dataStartRow };
}

// ─── §9 — HIERARKI KOLOM REKAPITULASI K2 ─────────────────────────────────────

/**
 * §9.2 — Kolom Rekapitulasi Ibu Hamil/Nifas/Menyusui
 */
export function getTreeRekapitulasiIbuHamilNifasMenyusui(): KolomTree<RekapitulasiIbuHamilNifasMenyusui>[] {
  return [
    {
      header: "Bulan dan Tahun",
      width: 16,
      align: "center",
      getValue: (r) => r.bulan_tahun,
    },
    {
      header: "Jumlah Sasaran",
      children: [
        {
          header: "Ibu Hamil",
          width: 12,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.ibu_hamil, m, "numerik"),
        },
        {
          header: "Ibu Nifas/Menyusui",
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.ibu_nifas_menyusui, m, "numerik"),
        },
      ],
    },
    {
      header: "Datang",
      children: [
        {
          header: "Ibu Hamil",
          width: 12,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.datang.ibu_hamil, m, "numerik"),
        },
        {
          header: "Ibu Nifas/Menyusui",
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.datang.ibu_nifas_menyusui, m, "numerik"),
        },
      ],
    },
    {
      header: "Tidak Datang",
      children: [
        {
          header: "Ibu Hamil",
          width: 12,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.tidak_datang.ibu_hamil, m, "numerik"),
        },
        {
          header: "Ibu Nifas/Menyusui",
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.tidak_datang.ibu_nifas_menyusui, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah Ibu Hamil/Nifas/Menyusui dengan Hasil Penimbangan/Pengukuran/Pemeriksaan",
      children: [
        {
          header: "Berat Badan",
          children: [
            {
              header: "Hijau",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.hijau, m, "numerik"),
            },
            {
              header: "Merah",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.berat_badan.merah, m, "numerik"),
            },
          ],
        },
        {
          header: "Lingkar Lengan Atas",
          children: [
            {
              header: "Hijau",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lingkar_lengan_atas.hijau, m, "numerik"),
            },
            {
              header: "Merah/KEK",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lingkar_lengan_atas.merah_kek, m, "numerik"),
            },
          ],
        },
        {
          header: "Tekanan Darah",
          children: [
            {
              header: "Hijau",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.tekanan_darah.hijau, m, "numerik"),
            },
            {
              header: "Merah",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.tekanan_darah.merah, m, "numerik"),
            },
          ],
        },
        {
          header: "Bergejala TBC",
          children: [
            {
              header: "Memenuhi 2 Gejala",
              width: 16,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.bergejala_tbc.memenuhi_2_gejala, m, "numerik"),
            },
          ],
        },
      ],
    },
    {
      header: "TTD",
      children: [
        {
          header: "Jumlah Ibu Hamil Mendapatkan TTD",
          width: 18,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.ttd.jumlah_ibu_hamil_mendapatkan_ttd, m, "numerik"),
        },
        {
          header: "Ibu Hamil Konsumsi TTD",
          children: [
            {
              header: "Setiap Hari",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.ttd.ibu_hamil_konsumsi_ttd.setiap_hari, m, "numerik"),
            },
            {
              header: "Tidak",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.ttd.ibu_hamil_konsumsi_ttd.tidak, m, "numerik"),
            },
          ],
        },
      ],
    },
    {
      header: "PMT Bumil KEK",
      children: [
        {
          header: "Jumlah Ibu Hamil yang Mendapatkan PMT Bumil KEK",
          width: 20,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.pmt_bumil_kek.jumlah_ibu_hamil_mendapatkan_pmt, m, "numerik"),
        },
        {
          header: "Ibu Hamil Konsumsi PMT",
          children: [
            {
              header: "Setiap Hari",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.pmt_bumil_kek.ibu_hamil_konsumsi_pmt.setiap_hari, m, "numerik"),
            },
            {
              header: "Tidak",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.pmt_bumil_kek.ibu_hamil_konsumsi_pmt.tidak, m, "numerik"),
            },
          ],
        },
      ],
    },
    {
      header: "Jumlah Ibu Hamil mengikuti Kelas Ibu Hamil",
      children: [
        {
          header: "Ya",
          width: 22,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil.ya, m, "numerik"),
        },
        {
          header: "Tidak",
          width: 22,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil.tidak, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah Ibu Nifas mendapatkan Vitamin A",
      children: [
        {
          header: "Ya",
          width: 10,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_nifas_mendapatkan_vitamin_a.ya, m, "numerik"),
        },
        {
          header: "Tidak",
          width: 10,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_nifas_mendapatkan_vitamin_a.tidak, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah Ibu Nifas/Menyusui mengikuti KB Pasca Persalinan",
      children: [
        {
          header: "Ya",
          width: 28,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan.ya, m, "numerik"),
        },
        {
          header: "Tidak",
          width: 28,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan.tidak, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah Ibu Hamil/Nifas/Menyusui mendapatkan Edukasi",
      width: 22,
      align: "center",
      getValue: (r, m) => resolveCellValue(r.jumlah_ibu_hamil_nifas_menyusui_mendapatkan_edukasi, m, "numerik"),
    },
    {
      header: "Jumlah Ibu Hamil/Nifas/Menyusui yang Dirujuk",
      children: [
        {
          header: "Ibu Hamil",
          width: 12,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_hamil, m, "numerik"),
        },
        {
          header: "Ibu Nifas/Menyusui",
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk.ibu_nifas_menyusui, m, "numerik"),
        },
      ],
    },
  ];
}

/**
 * §9.3 — Kolom Rekapitulasi Bayi/Balita/Apras
 */
export function getTreeRekapitulasiBayiBalitaApras(
  aturan?: readonly AturanStatusUsiaItem[] | null,
): KolomTree<RekapitulasiBayiBalitaApras>[] {
  const labels = buildStatusUsiaLabels(aturan);
  const bayiHeaderAscii = `Bayi (${labels.bayiAscii})`;
  const bayiHeaderLong = `Bayi (${labels.bayiLong})`;
  const balitaAprasHeaderAscii = `Balita & Apras (${labels.balitaAprasAscii})`;

  return [
    {
      header: "Bulan dan Tahun",
      width: 16,
      align: "center",
      getValue: (r) => r.bulan_tahun,
    },
    {
      header: "Jumlah Sasaran",
      children: [
        {
          header: bayiHeaderAscii,
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.bayi_0_5_bulan, m, "numerik"),
        },
        {
          header: balitaAprasHeaderAscii,
          width: 20,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.balita_apras_6_71_bulan, m, "numerik"),
        },
      ],
    },
    {
      header: "Datang",
      children: [
        {
          header: bayiHeaderAscii,
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.datang.bayi_0_5_bulan, m, "numerik"),
        },
        {
          header: balitaAprasHeaderAscii,
          width: 20,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.datang.balita_apras_6_71_bulan, m, "numerik"),
        },
      ],
    },
    {
      header: "Tidak Datang",
      children: [
        {
          header: bayiHeaderAscii,
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.tidak_datang.bayi_0_5_bulan, m, "numerik"),
        },
        {
          header: balitaAprasHeaderAscii,
          width: 20,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.tidak_datang.balita_apras_6_71_bulan, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah Bayi/Balita/Apras dengan Hasil Penimbangan dan Pengukuran/Pemantauan/Pemeriksaan",
      children: [
        {
          header: "Sasaran dengan ceklis perkembangan",
          children: [
            {
              header: "Lengkap",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.balita_dengan_ceklis_perkembangan.lengkap, m, "numerik"),
            },
            {
              header: "Tidak Lengkap",
              width: 14,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.balita_dengan_ceklis_perkembangan.tidak_lengkap, m, "numerik"),
            },
          ],
        },
        {
          header: "BB/Usia (0–71 bulan)",
          children: [
            {
              header: "Naik (N)",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.naik_n, m, "numerik"),
            },
            {
              header: "Tidak Naik (T)",
              width: 16,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.tidak_naik_bgm_atas_oranye, m, "numerik"),
            },
            {
              header: "Gizi Baik",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.gizi_baik, m, "numerik"),
            },
            {
              header: "Gizi Buruk / Gizi Kurang / Berisiko Gizi Lebih / Gizi Lebih / Obesitas",
              width: 26,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bb_usia_0_5_tahun.gizi_buruk_kurang_lebih_obesitas, m, "numerik"),
            },
          ],
        },
        {
          header: "Hasil Pengukuran PB/TB/Usia 0–71 bulan",
          children: [
            {
              header: "Normal",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_pb_tb_usia_0_5_tahun.normal, m, "numerik"),
            },
            {
              header: "Sangat Pendek dan Pendek / Tinggi melebihi normal",
              width: 24,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_pb_tb_usia_0_5_tahun.sangat_pendek_pendek_tinggi_melebihi, m, "numerik"),
            },
          ],
        },
        {
          header: "Hasil Pengukuran BB/PB atau BB/TB",
          children: [
            {
              header: "Gizi Baik",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_bb_pb_atau_bb_tb.gizi_baik, m, "numerik"),
            },
            {
              header: "Gizi Buruk / Gizi Kurang / Berisiko Gizi Lebih / Gizi Lebih / Obesitas",
              width: 26,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_bb_pb_atau_bb_tb.gizi_buruk_kurang_lebih_obesitas, m, "numerik"),
            },
          ],
        },
        {
          header: "Hasil Pengukuran Lingkar Kepala",
          children: [
            {
              header: "Normal",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_lingkar_kepala.normal, m, "numerik"),
            },
            {
              header: "Melebihi normal / Kurang dari normal",
              width: 22,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.hasil_pengukuran_lingkar_kepala.melebihi_kurang_normal, m, "numerik"),
            },
          ],
        },
        {
          header: "Lingkar Lengan Atas",
          children: [
            {
              header: "Normal",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.lingkar_lengan_atas.normal, m, "numerik"),
            },
            {
              header: "Gizi Kurang / Gizi Buruk",
              width: 18,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.lingkar_lengan_atas.gizi_kurang_buruk, m, "numerik"),
            },
          ],
        },
        {
          header: "Bergejala TBC",
          children: [
            {
              header: "Memenuhi 2 gejala",
              width: 16,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemantauan_pemeriksaan.bergejala_tbc.memenuhi_2_gejala, m, "numerik"),
            },
          ],
        },
      ],
    },
    {
      header: "Sasaran mendapat",
      children: [
        {
          header: "ASI Ekslusif (0–71 bulan)",
          width: 18,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_bayi_balita_mendapat.asi_eksklusif_0_5_bulan, m, "numerik"),
        },
        {
          header: "MP ASI (0-71 bulan)",
          width: 20,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_bayi_balita_mendapat.mp_asi_6_71_bulan_sesuai, m, "numerik"),
        },
        {
          header: "Imunisasi",
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_bayi_balita_mendapat.imunisasi, m, "numerik"),
        },
        {
          header: "Vitamin A",
          width: 12,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_bayi_balita_mendapat.vitamin_a, m, "numerik"),
        },
        {
          header: "Obat Cacing",
          width: 12,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_bayi_balita_mendapat.obat_cacing, m, "numerik"),
        },
        {
          header: "MT Pangan Lokal",
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_bayi_balita_mendapat.mt_pangan_lokal, m, "numerik"),
        },
        {
          header: "Jumlah sasaran mendapatkan edukasi",
          width: 22,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_bayi_balita_mendapat.jumlah_sasaran_mendapatkan_edukasi, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah Sasaran Sakit",
      width: 16,
      align: "center",
      getValue: (r, m) => resolveCellValue(r.jumlah_balita_sakit, m, "numerik"),
    },
    {
      header: "Jumlah sasaran dirujuk",
      children: [
        {
          header: bayiHeaderLong,
          width: 16,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran_dirujuk.bayi_0_5_bulan, m, "numerik"),
        },
        {
          header: balitaAprasHeaderAscii,
          width: 20,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran_dirujuk.balita_apras_6_bulan_6_tahun, m, "numerik"),
        },
      ],
    },
  ];
}

/**
 * §9.4 — Kolom Rekapitulasi Anak/Remaja
 */
export function getTreeRekapitulasiAnakRemaja(
  aturan?: readonly AturanStatusUsiaItem[] | null,
): KolomTree<RekapitulasiAnakRemaja>[] {
  const labels = buildStatusUsiaLabels(aturan);
  const anakHeader = `Anak (${labels.anakTitleRange})`;
  const remajaHeader = `Remaja (${labels.remajaTitleRange})`;

  return [
    {
      header: "Bulan dan Tahun",
      width: 16,
      align: "center",
      getValue: (r) => r.bulan_tahun,
    },
    {
      header: "Jumlah Sasaran",
      children: [
        {
          header: anakHeader,
          width: 12,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.usia_6_9_tahun, m, "numerik"),
        },
        {
          header: remajaHeader,
          width: 14,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.usia_10_17_tahun, m, "numerik"),
        },
        {
          header: "Datang",
          children: [
            {
              header: anakHeader,
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.datang.usia_6_9_tahun, m, "numerik"),
            },
            {
              header: remajaHeader,
              width: 14,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.datang.usia_10_17_tahun, m, "numerik"),
            },
          ],
        },
        {
          header: "Tidak Datang",
          children: [
            {
              header: anakHeader,
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.tidak_datang.usia_6_9_tahun, m, "numerik"),
            },
            {
              header: remajaHeader,
              width: 14,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.jumlah_sasaran.tidak_datang.usia_10_17_tahun, m, "numerik"),
            },
          ],
        },
      ],
    },
    {
      header: "Jumlah sasaran dengan Hasil Penimbangan/Pengukuran/Pemeriksaan",
      children: [
        {
          header: "IMT",
          children: [
            {
              header: "Sangat Kurus",
              width: 12,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.imt.sangat_kurus, m, "numerik"),
            },
            {
              header: "Kurus",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.imt.kurus, m, "numerik"),
            },
            {
              header: "Normal",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.imt.normal, m, "numerik"),
            },
            {
              header: "Gemuk",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.imt.gemuk, m, "numerik"),
            },
            {
              header: "Obesitas",
              width: 10,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.imt.obesitas, m, "numerik"),
            },
          ],
        },
        {
          header: "Remaja berusia ≥15 tahun",
          children: [
            {
              header: "Lingkar Perut (Cm)",
              width: 16,
              align: "center",
              getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.lingkar_perut_cm, m, "numerik"),
            },
            {
              header: "Tekanan Darah",
              children: [
                {
                  header: "Rendah",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.tekanan_darah.rendah, m, "numerik"),
                },
                {
                  header: "Normal",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.tekanan_darah.normal, m, "numerik"),
                },
                {
                  header: "Tinggi",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.tekanan_darah.tinggi, m, "numerik"),
                },
              ],
            },
            {
              header: "Gula Darah",
              children: [
                {
                  header: "Rendah",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.gula_darah.rendah, m, "numerik"),
                },
                {
                  header: "Normal",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.gula_darah.normal, m, "numerik"),
                },
                {
                  header: "Tinggi",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.gula_darah.tinggi, m, "numerik"),
                },
              ],
            },
            {
              header: "Remaja Perempuan",
              children: [
                {
                  header: "Anemia",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.remaja_perempuan.anemia, m, "numerik"),
                },
                {
                  header: "Tidak Anemia",
                  width: 12,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.remaja_berusia_ge_15_tahun.remaja_perempuan.tidak_anemia, m, "numerik"),
                },
              ],
            },
          ],
        },
      ],
    },
    {
      header: "Bergejala TBC (Memenuhi >=2 gejala)",
      width: 20,
      align: "center",
      getValue: (r, m) => resolveCellValue(r.bergejala_tbc.memenuhi_gejala_ge_2, m, "numerik"),
    },
    {
      header: "Skrining Masalah Kesehatan HEEADSSS",
      children: [
        {
          header: "(memenuhi kriteria Wajib Rujuk pada Form Anak/Remaja)",
          width: 26,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.skrining_masalah_kesehatan_heeadsss.bermasalah, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah sasaran",
      children: [
        {
          header: "yang mendapatkan edukasi",
          width: 18,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_anak_remaja_mendapatkan_edukasi, m, "numerik"),
        },
      ],
    },
    {
      header: "Jumlah sasaran",
      children: [
        {
          header: "yang dirujuk",
          width: 14,
          align: "center",
          getValue: (r, m) => resolveCellValue(r.jumlah_anak_remaja_dirujuk, m, "numerik"),
        },
      ],
    },
  ];
}

// ─── §10 — HIERARKI KOLOM REKAPITULASI K3 ─────────────────────────────────────

/**
 * §10.2 — Kolom Rekapitulasi Dewasa/Lansia
 * §18.22: Tabel Rekapitulasi K3 Dewasa/Lansia TIDAK menampilkan kolom Datang/Tidak Datang.
 */
export function getTreeRekapitulasiDewasaLansia(
  aturan?: readonly AturanStatusUsiaItem[] | null,
): KolomTree<RekapitulasiDewasaLansia>[] {
  const ambang = getAmbangUsia(aturan);
  return [
    {
      header: "Bulan dan Tahun",
      width: 16,
      align: "center",
      getValue: (r) => r.bulan_tahun,
    },
    {
      header: "Hasil Penimbangan / Pengukuran / Pemeriksaan",
      children: [
        {
          header: "Dewasa/Lansia",
          children: [
            {
              header: "IMT",
              children: [
                {
                  header: "Sangat Kurus",
                  width: 12,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.sangat_kurus, m, "numerik"),
                },
                {
                  header: "Kurus",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.kurus, m, "numerik"),
                },
                {
                  header: "Normal",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.normal, m, "numerik"),
                },
                {
                  header: "Gemuk",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.gemuk, m, "numerik"),
                },
                {
                  header: "Obesitas",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.imt.obesitas, m, "numerik"),
                },
              ],
            },
            {
              header: "Lingkar Perut",
              children: [
                {
                  header: "Laki-laki > 90 Cm",
                  width: 16,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.lingkar_perut.laki_laki_gt_90_cm, m, "numerik"),
                },
                {
                  header: "Perempuan > 80Cm",
                  width: 16,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.lingkar_perut.perempuan_gt_80_cm, m, "numerik"),
                },
              ],
            },
            {
              header: "Tekanan Darah",
              children: [
                {
                  header: "Rendah",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.tekanan_darah.rendah, m, "numerik"),
                },
                {
                  header: "Normal",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.tekanan_darah.normal, m, "numerik"),
                },
                {
                  header: "Tinggi",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.tekanan_darah.tinggi, m, "numerik"),
                },
              ],
            },
            {
              header: "Gula Darah",
              children: [
                {
                  header: "Rendah",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.gula_darah.rendah, m, "numerik"),
                },
                {
                  header: "Normal",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.gula_darah.normal, m, "numerik"),
                },
                {
                  header: "Tinggi",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.dewasa_lansia.gula_darah.tinggi, m, "numerik"),
                },
              ],
            },
          ],
        },
        {
          header: `Skrining kesehatan Jiwa (Usia >=${ambang.dewasaMinTahun} tahun)`,
          children: [
            {
              header: "Kesehatan Jiwa",
              children: [
                {
                  header: "<=5",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.skrining_kesehatan_jiwa.le_5, m, "numerik"),
                },
                {
                  header: ">=6",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.skrining_kesehatan_jiwa.ge_6, m, "numerik"),
                },
                {
                  header: "Jika pertanyaan Pikiran Mengakhiri Hidup=Ya",
                  width: 24,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.skrining_kesehatan_jiwa.pikiran_mengakhiri_hidup_ya, m, "numerik"),
                },
              ],
            },
          ],
        },
        {
          header: "Skrining PUMA/PPOK (Dewasa >=40 tahun)",
          children: [
            {
              header: "Normal",
              children: [
                {
                  header: "<=6",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.skrining_puma_ppok.normal_le_6, m, "numerik"),
                },
              ],
            },
            {
              header: "Tinggi",
              children: [
                {
                  header: ">6",
                  width: 10,
                  align: "center",
                  getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.skrining_puma_ppok.tinggi_gt_6, m, "numerik"),
                },
              ],
            },
          ],
        },
        {
          header: `Lansia (>=${ambang.lansiaMinTahun} tahun)`,
          children: [
            {
              header: "Tingkat Ketergantungan (AKS)",
              children: [
                {
                  header: "Kategori A",
                  children: [
                    {
                      header: "M",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_a.m, m, "numerik"),
                    },
                  ],
                },
                {
                  header: "Kategori B",
                  children: [
                    {
                      header: "R",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_b.r, m, "numerik"),
                    },
                    {
                      header: "S",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_b.s, m, "numerik"),
                    },
                  ],
                },
                {
                  header: "Kategori C",
                  children: [
                    {
                      header: "B",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_c.b, m, "numerik"),
                    },
                    {
                      header: "T",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.tingkat_ketergantungan_aks.kategori_c.t, m, "numerik"),
                    },
                  ],
                },
              ],
            },
            {
              header: "Skrining Lansia Sederhana (SKILAS)",
              children: [
                {
                  header: "Kognitif",
                  children: [
                    {
                      header: "Ya",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.kognitif.ya, m, "numerik"),
                    },
                    {
                      header: "Tidak",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.kognitif.tidak, m, "numerik"),
                    },
                  ],
                },
                {
                  header: "Gerak",
                  children: [
                    {
                      header: "Ya",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.gerak.ya, m, "numerik"),
                    },
                    {
                      header: "Tidak",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.gerak.tidak, m, "numerik"),
                    },
                  ],
                },
              ],
            },
            {
              header: "Skrining Lansia Sederhana (SKILAS)",
              children: [
                {
                  header: "Malnutrisi",
                  children: [
                    {
                      header: "Ya",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.malnutrisi.ya, m, "numerik"),
                    },
                    {
                      header: "Tidak",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.malnutrisi.tidak, m, "numerik"),
                    },
                  ],
                },
                {
                  header: "Pendengaran",
                  children: [
                    {
                      header: "Ya",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.pendengaran.ya, m, "numerik"),
                    },
                    {
                      header: "Tidak",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.pendengaran.tidak, m, "numerik"),
                    },
                  ],
                },
              ],
            },
            {
              header: "Skrining Lansia Sederhana (SKILAS)",
              children: [
                {
                  header: "Penglihatan",
                  children: [
                    {
                      header: "Ya",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.penglihatan.ya, m, "numerik"),
                    },
                    {
                      header: "Tidak",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.penglihatan.tidak, m, "numerik"),
                    },
                  ],
                },
                {
                  header: "Depresi",
                  children: [
                    {
                      header: "Ya",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.depresi.ya, m, "numerik"),
                    },
                    {
                      header: "Tidak",
                      width: 8,
                      align: "center",
                      getValue: (r, m) => resolveCellValue(r.hasil_penimbangan_pengukuran_pemeriksaan.lansia.skilas.depresi.tidak, m, "numerik"),
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
    {
      header: "Jumlah Dewasa/Lansia yang mendapatkan Edukasi",
      width: 22,
      align: "center",
      getValue: (r, m) => resolveCellValue(r.jumlah_dewasa_lansia_yang_mendapatkan_edukasi, m, "numerik"),
    },
    {
      header: "Jumlah Dewasa/Lansia yang dirujuk",
      width: 16,
      align: "center",
      getValue: (r, m) => resolveCellValue(r.jumlah_dewasa_lansia_yang_dirujuk, m, "numerik"),
    },
  ];
}

// ─── §11 & §12 — HIERARKI KOLOM DATA REGISTER ─────────────────────────────────

/**
 * Format teks jenis kelamin untuk sel Excel Data Register.
 * Mengubah format database raw/enum ("LAKI_LAKI", "PEREMPUAN", dll.)
 * menjadi "Laki-Laki" dan "Perempuan" yang ramah pengguna.
 */
export function formatJenisKelaminExcel(val: unknown): string {
  if (val === null || val === undefined) return "-";
  const str = String(val).trim();
  if (!str || str === "-" || str === "null" || str === "undefined") return "-";
  const upper = str.toUpperCase();
  if (upper === "PEREMPUAN" || upper === "P") {
    return "Perempuan";
  }
  if (
    upper === "LAKI_LAKI" ||
    upper === "LAKI-LAKI" ||
    upper === "LAKI LAKI" ||
    upper === "L" ||
    upper.includes("LAKI")
  ) {
    return "Laki-Laki";
  }
  return str;
}

const DAFTAR_BULAN_TREE: readonly BulanKolom[] = [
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

function buildKunjunganKolomChildren<TRow extends { kunjungan_bulanan: Record<BulanKolom, number | null> }>(): KolomTree<TRow>[] {
  return DAFTAR_BULAN_TREE.map((bln) => ({
    header: bln,
    width: 8,
    align: "center",
    getValue: (row: TRow) => {
      const val = row.kunjungan_bulanan[bln];
      // Jika null: bulan masa depan -> blank (§17.1)
      if (val === null || val === undefined) return null;
      // Jika numerik -> return angka (0 atau >0)
      return val;
    },
  }));
}

/**
 * §11.2 — Kolom Data Register Ibu Hamil/Nifas/Menyusui
 */
export function getTreeRegisterIbuHamilNifasMenyusui(): KolomTree<BarisRegisterIbuHamilNifasMenyusui>[] {
  return [
    {
      header: "No",
      width: 6,
      align: "center",
      getValue: (r) => r.no,
    },
    {
      header: "Sasaran Ibu Hamil/Nifas/Menyusui",
      children: [
        {
          header: "Nama Ibu",
          width: 22,
          align: "left",
          getValue: (r) => r.nama_ibu,
        },
        {
          header: "Nama Suami",
          width: 20,
          align: "left",
          getValue: (r) => r.nama_suami || "-",
        },
        {
          header: "Nama Bayi",
          width: 20,
          align: "left",
          getValue: (r) => r.nama_bayi || "-",
        },
      ],
    },
    {
      header: "Jumlah kunjungan dan Jumlah Sasaran Ibu Hamil/Nifas/Menyusui",
      children: buildKunjunganKolomChildren<BarisRegisterIbuHamilNifasMenyusui>(),
    },
  ];
}

/**
 * §11.3 — Kolom Data Register Bayi/Balita/Apras
 */
export function getTreeRegisterBayiBalitaApras(): KolomTree<BarisRegisterBayiBalitaApras>[] {
  return [
    {
      header: "No",
      width: 6,
      align: "center",
      getValue: (r) => r.no,
    },
    {
      header: "Nama Bayi/Balita/Apras",
      width: 24,
      align: "left",
      getValue: (r) => r.nama_bayi_balita_apras,
    },
    {
      header: "Jenis Kelamin",
      width: 14,
      align: "center",
      getValue: (r) => formatJenisKelaminExcel(r.jenis_kelamin),
    },
    {
      header: "Tanggal Lahir",
      width: 14,
      align: "center",
      getValue: (r) => r.tanggal_lahir,
    },
    {
      header: "Nama",
      children: [
        {
          header: "Ibu",
          width: 20,
          align: "left",
          getValue: (r) => r.nama_ibu || "-",
        },
        {
          header: "Ayah",
          width: 20,
          align: "left",
          getValue: (r) => r.nama_ayah || "-",
        },
      ],
    },
    {
      header: "Jumlah Kunjungan dan Jumlah Sasaran Bayi/Balita/Apras",
      children: buildKunjunganKolomChildren<BarisRegisterBayiBalitaApras>(),
    },
  ];
}

/**
 * §11.4 — Kolom Data Register Anak/Remaja
 */
export function getTreeRegisterAnakRemaja(): KolomTree<BarisRegisterAnakRemaja>[] {
  return [
    {
      header: "No",
      width: 6,
      align: "center",
      getValue: (r) => r.no,
    },
    {
      header: "Nama Anak/Remaja",
      width: 24,
      align: "left",
      getValue: (r) => r.nama_anak_remaja,
    },
    {
      header: "Jenis Kelamin",
      width: 14,
      align: "center",
      getValue: (r) => formatJenisKelaminExcel(r.jenis_kelamin),
    },
    {
      header: "Tanggal Lahir",
      width: 14,
      align: "center",
      getValue: (r) => r.tanggal_lahir,
    },
    {
      header: "Nama",
      children: [
        {
          header: "Ibu",
          width: 20,
          align: "left",
          getValue: (r) => r.nama_ibu || "-",
        },
        {
          header: "Ayah",
          width: 20,
          align: "left",
          getValue: (r) => r.nama_ayah || "-",
        },
      ],
    },
    {
      header: "Jumlah Kunjungan dan Jumlah Sasaran Anak/Remaja",
      children: buildKunjunganKolomChildren<BarisRegisterAnakRemaja>(),
    },
  ];
}

/**
 * §12.2 — Kolom Data Register Dewasa/Lansia
 */
export function getTreeRegisterDewasaLansia(): KolomTree<BarisRegisterDewasaLansia>[] {
  return [
    {
      header: "No",
      width: 6,
      align: "center",
      getValue: (r) => r.no,
    },
    {
      header: "Nama Dewasa/Lansia",
      width: 26,
      align: "left",
      getValue: (r) => r.nama_dewasa_lansia,
    },
    {
      header: "Jenis Kelamin",
      width: 14,
      align: "center",
      getValue: (r) => formatJenisKelaminExcel(r.jenis_kelamin),
    },
    {
      header: "Tanggal Lahir",
      width: 14,
      align: "center",
      getValue: (r) => r.tanggal_lahir,
    },
    {
      header: "Jumlah Kunjungan dan Jumlah Sasaran Dewasa/Lansia",
      children: buildKunjunganKolomChildren<BarisRegisterDewasaLansia>(),
    },
  ];
}

// ─── GENERATOR UTAMA EXCEL WORKBOOK ──────────────────────────────────────────

export interface GenerateExcelOptions {
  jenis_file: JenisFileLaporan;
  output: NamaOutputLaporan;
  rw: string;
  rt?: string;
  tahun: number;
  bulan?: number; // jika ekspor bulanan tunggal
  aturan?: readonly AturanStatusUsiaItem[] | null;
}

export async function generateExcelWorkbook(
  laporanData: HasilEngineLaporan | HasilEngineLaporanTahunan,
  options: GenerateExcelOptions,
): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SIPM Sida Mukti";
  workbook.lastModifiedBy = "SIPM Sida Mukti";
  workbook.created = new Date();
  workbook.modified = new Date();

  const { jenis_file } = options;

  if (jenis_file === "Tabel_Rekapitulasi") {
    await renderWorksheetRekapitulasi(workbook, laporanData, options);
  } else {
    await renderWorksheetDataRegister(workbook, laporanData, options);
  }

  return workbook;
}

export async function generateExcelBuffer(
  laporanData: HasilEngineLaporan | HasilEngineLaporanTahunan,
  options: GenerateExcelOptions,
): Promise<Buffer> {
  const workbook = await generateExcelWorkbook(laporanData, options);
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

// ─── Render Worksheet Rekapitulasi ───────────────────────────────────────────

async function renderWorksheetRekapitulasi(
  workbook: ExcelJS.Workbook,
  laporanData: HasilEngineLaporan | HasilEngineLaporanTahunan,
  options: GenerateExcelOptions,
): Promise<void> {
  const { output, rw, rt } = options;
  const worksheet = workbook.addWorksheet("Rekapitulasi");
  worksheet.views = [{ showGridLines: true }];

  // Judul Utama Dinamis (§8.1 & §8.2)
  const judulUtama = `Tabel Rekapitulasi ${output}`;

  // Tentukan tree kolom berdasarkan sasaran (§9, §10, §17.3)
  let tree: KolomTree[];
  switch (output) {
    case NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI:
      tree = getTreeRekapitulasiIbuHamilNifasMenyusui();
      break;
    case NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS:
      tree = getTreeRekapitulasiBayiBalitaApras(options.aturan);
      break;
    case NAMA_OUTPUT_LAPORAN.ANAK_REMAJA:
      tree = getTreeRekapitulasiAnakRemaja(options.aturan);
      break;
    case NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA:
      tree = getTreeRekapitulasiDewasaLansia(options.aturan);
      break;
    default:
      throw new Error(`Output rekapitulasi tidak didukung: ${output}`);
  }

  const leaves = ambilLeafColumns(tree);
  const totalColumns = leaves.length;

  // Render identitas & header bertingkat
  const { dataStartRow } = renderIdentitasDanHeader({
    worksheet,
    workbook,
    judulUtama,
    nomorRw: rw,
    nomorRt: rt,
    kolomTree: tree,
    totalColumns,
  });

  // Ekstrak baris data
  type DataRekapitulasiRow =
    | RekapitulasiIbuHamilNifasMenyusui
    | RekapitulasiBayiBalitaApras
    | RekapitulasiAnakRemaja
    | RekapitulasiDewasaLansia;

  const barisDataList: { data: DataRekapitulasiRow | null; isMasaDepan: boolean; bulanLabel: string }[] = [];

  if ("hasil_per_bulan" in laporanData) {
    // Laporan Tahunan (12 bulan Jan-Des)
    for (const h of laporanData.hasil_per_bulan) {
      const bNama = NAMA_BULAN_INDONESIA[h.parameter.bulan] || `Bulan ${h.parameter.bulan}`;
      const bulanLabel = `${bNama} ${h.parameter.tahun}`;

      if (!h.snapshot_tersedia) {
        barisDataList.push({ data: null, isMasaDepan: true, bulanLabel });
        continue;
      }
      const dataRow =
        h.rekapitulasi_ibu_hamil_nifas_menyusui ||
        h.rekapitulasi_bayi_balita_apras ||
        h.rekapitulasi_anak_remaja ||
        h.rekapitulasi_dewasa_lansia ||
        null;
      barisDataList.push({
        data: dataRow,
        isMasaDepan: h.is_masa_depan,
        bulanLabel,
      });
    }
  } else {
    // Laporan Bulanan Tunggal
    const bNama =
      laporanData.parameter.bulan && NAMA_BULAN_INDONESIA[laporanData.parameter.bulan]
        ? NAMA_BULAN_INDONESIA[laporanData.parameter.bulan]
        : "";
    const bulanLabel = bNama
      ? `${bNama} ${laporanData.parameter.tahun}`
      : `${laporanData.parameter.tahun}`;

    if (laporanData.snapshot_tersedia) {
      const dataRow =
        laporanData.rekapitulasi_ibu_hamil_nifas_menyusui ||
        laporanData.rekapitulasi_bayi_balita_apras ||
        laporanData.rekapitulasi_anak_remaja ||
        laporanData.rekapitulasi_dewasa_lansia ||
        null;
      barisDataList.push({
        data: dataRow,
        isMasaDepan: laporanData.is_masa_depan,
        bulanLabel,
      });
    } else {
      barisDataList.push({ data: null, isMasaDepan: true, bulanLabel });
    }
  }

  // Render setiap baris data
  let currentRowIdx = dataStartRow;
  for (const item of barisDataList) {
    const excelRow = worksheet.getRow(currentRowIdx);
    excelRow.height = 20;

    leaves.forEach((leaf, leafIdx) => {
      const cell = excelRow.getCell(leafIdx + 1);
      cell.border = STYLES.thinBorder;
      cell.alignment = {
        vertical: "middle",
        horizontal: leaf.align || "center",
      };

      if (leafIdx === 0) {
        // Kolom pertama adalah "Bulan dan Tahun" - selalu tampilkan nama periode
        cell.value = cleanCellValue(item.data?.bulan_tahun || item.bulanLabel);
      } else if (!item.data || item.isMasaDepan) {
        // §17.1 & §6.2: cell blank untuk periode future / belum terlaksana
        cell.value = null;
      } else {
        const val = leaf.getValue ? (leaf.getValue as (r: unknown, m: boolean) => unknown)(item.data, item.isMasaDepan) : null;
        cell.value = cleanCellValue(val);
      }
    });

    currentRowIdx++;
  }
}

// ─── Render Worksheet Data Register ──────────────────────────────────────────

async function renderWorksheetDataRegister(
  workbook: ExcelJS.Workbook,
  laporanData: HasilEngineLaporan | HasilEngineLaporanTahunan,
  options: GenerateExcelOptions,
): Promise<void> {
  const { output, rw, rt } = options;
  const worksheet = workbook.addWorksheet("Data Register");
  worksheet.views = [{ showGridLines: true }];

  // Judul Utama Dinamis (§8.1 & §8.2)
  const judulUtama = `Data Register ${output}`;

  // Ambil DataRegisterResult dari laporan
  const registerResult =
    "data_register" in laporanData ? laporanData.data_register : undefined;

  // Tentukan tree kolom berdasarkan sasaran (§11, §12, §17.3)
  let tree: KolomTree[];
  let barisList: Record<string, unknown>[] = [];
  let ringkasan: RingkasanRegisterBulanan | null = null;
  let identityColSpan = 4; // jumlah kolom sebelum kolom bulan (untuk merge label ringkasan)

  switch (output) {
    case NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI: {
      tree = getTreeRegisterIbuHamilNifasMenyusui();
      identityColSpan = 4; // No, Nama Ibu, Nama Suami, Nama Bayi
      if (registerResult) {
        if ("tipe" in registerResult && registerResult.tipe === "Ibu Hamil/Nifas/Menyusui") {
          barisList = registerResult.data.baris as unknown as Record<string, unknown>[];
          ringkasan = registerResult.data.ringkasan;
        } else {
          const raw = registerResult as unknown as { baris?: Record<string, unknown>[]; ringkasan?: RingkasanRegisterBulanan };
          barisList = raw.baris || [];
          ringkasan = raw.ringkasan || null;
        }
      }
      break;
    }
    case NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS: {
      tree = getTreeRegisterBayiBalitaApras();
      identityColSpan = 6; // No, Nama Bayi, JK, Tgl Lahir, Nama Ibu, Nama Ayah
      if (registerResult) {
        if ("tipe" in registerResult && registerResult.tipe === "Bayi/Balita/Apras") {
          barisList = registerResult.data.baris as unknown as Record<string, unknown>[];
          ringkasan = registerResult.data.ringkasan;
        } else {
          const raw = registerResult as unknown as { baris?: Record<string, unknown>[]; ringkasan?: RingkasanRegisterBulanan };
          barisList = raw.baris || [];
          ringkasan = raw.ringkasan || null;
        }
      }
      break;
    }
    case NAMA_OUTPUT_LAPORAN.ANAK_REMAJA: {
      tree = getTreeRegisterAnakRemaja();
      identityColSpan = 6; // No, Nama Anak, JK, Tgl Lahir, Nama Ibu, Nama Ayah
      if (registerResult) {
        if ("tipe" in registerResult && registerResult.tipe === "Anak/Remaja") {
          barisList = registerResult.data.baris as unknown as Record<string, unknown>[];
          ringkasan = registerResult.data.ringkasan;
        } else {
          const raw = registerResult as unknown as { baris?: Record<string, unknown>[]; ringkasan?: RingkasanRegisterBulanan };
          barisList = raw.baris || [];
          ringkasan = raw.ringkasan || null;
        }
      }
      break;
    }
    case NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA: {
      tree = getTreeRegisterDewasaLansia();
      identityColSpan = 4; // No, Nama Dewasa/Lansia, JK, Tgl Lahir
      if (registerResult) {
        if ("tipe" in registerResult && registerResult.tipe === "Dewasa/Lansia") {
          barisList = registerResult.data.baris as unknown as Record<string, unknown>[];
          ringkasan = registerResult.data.ringkasan;
        } else {
          const raw = registerResult as unknown as { baris?: Record<string, unknown>[]; ringkasan?: RingkasanRegisterBulanan };
          barisList = raw.baris || [];
          ringkasan = raw.ringkasan || null;
        }
      }
      break;
    }
    default:
      throw new Error(`Output data register tidak didukung: ${output}`);
  }

  const leaves = ambilLeafColumns(tree);
  const totalColumns = leaves.length;

  // Render identitas & header bertingkat
  const { dataStartRow } = renderIdentitasDanHeader({
    worksheet,
    workbook,
    judulUtama,
    nomorRw: rw,
    nomorRt: rt,
    kolomTree: tree,
    totalColumns,
  });

  // Render baris data register sasaran
  let currentRowIdx = dataStartRow;
  for (const baris of barisList) {
    const excelRow = worksheet.getRow(currentRowIdx);
    excelRow.height = 20;

    leaves.forEach((leaf, leafIdx) => {
      const cell = excelRow.getCell(leafIdx + 1);
      cell.border = STYLES.thinBorder;
      cell.alignment = {
        vertical: "middle",
        horizontal: leaf.align || "left",
      };

      const val = leaf.getValue ? (leaf.getValue as (b: unknown, m: boolean) => unknown)(baris, false) : null;
      cell.value = cleanCellValue(val);
    });

    currentRowIdx++;
  }

  // Baris Ringkasan Bawah: Jumlah Kunjungan & Jumlah Sasaran (§11.2, §11.3, §11.4, §12.2)
  if (ringkasan) {
    // 1. Baris Jumlah Kunjungan
    const rowKunjungan = worksheet.getRow(currentRowIdx);
    rowKunjungan.height = 22;
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, identityColSpan);
    const cellLabelKunjungan = worksheet.getCell(currentRowIdx, 1);
    cellLabelKunjungan.value = "Jumlah Kunjungan";
    cellLabelKunjungan.fill = STYLES.summaryFill;
    cellLabelKunjungan.font = STYLES.summaryFont;
    cellLabelKunjungan.alignment = { horizontal: "center", vertical: "middle" };
    cellLabelKunjungan.border = STYLES.thinBorder;

    // Pastikan border terpasang di seluruh sel yang dimerge
    for (let c = 1; c <= identityColSpan; c++) {
      rowKunjungan.getCell(c).border = STYLES.thinBorder;
      rowKunjungan.getCell(c).fill = STYLES.summaryFill;
    }

    DAFTAR_BULAN_TREE.forEach((bln, idx) => {
      const cellCol = identityColSpan + idx + 1;
      const cell = rowKunjungan.getCell(cellCol);
      cell.fill = STYLES.summaryFill;
      cell.font = STYLES.summaryFont;
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = STYLES.thinBorder;
      const val = ringkasan.jumlah_kunjungan ? ringkasan.jumlah_kunjungan[bln] : null;
      // null jika bulan masa depan (§17.1)
      cell.value = val === null || val === undefined ? null : cleanCellValue(val);
    });

    currentRowIdx++;

    // 2. Baris Jumlah Sasaran
    const rowSasaran = worksheet.getRow(currentRowIdx);
    rowSasaran.height = 22;
    worksheet.mergeCells(currentRowIdx, 1, currentRowIdx, identityColSpan);
    const cellLabelSasaran = worksheet.getCell(currentRowIdx, 1);
    cellLabelSasaran.value = "Jumlah Sasaran";
    cellLabelSasaran.fill = STYLES.summaryFill;
    cellLabelSasaran.font = STYLES.summaryFont;
    cellLabelSasaran.alignment = { horizontal: "center", vertical: "middle" };
    cellLabelSasaran.border = STYLES.thinBorder;

    for (let c = 1; c <= identityColSpan; c++) {
      rowSasaran.getCell(c).border = STYLES.thinBorder;
      rowSasaran.getCell(c).fill = STYLES.summaryFill;
    }

    DAFTAR_BULAN_TREE.forEach((bln, idx) => {
      const cellCol = identityColSpan + idx + 1;
      const cell = rowSasaran.getCell(cellCol);
      cell.fill = STYLES.summaryFill;
      cell.font = STYLES.summaryFont;
      cell.alignment = { horizontal: "center", vertical: "middle" };
      cell.border = STYLES.thinBorder;
      const val = ringkasan.jumlah_sasaran ? ringkasan.jumlah_sasaran[bln] : null;
      cell.value = val === null || val === undefined ? null : cleanCellValue(val);
    });
  }
}
