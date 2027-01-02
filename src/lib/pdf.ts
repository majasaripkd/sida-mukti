/**
 * Foundation dan Kontrak Standar Dokumen PDF Posyandu
 * Dokumen Sumber: _Global/06.md
 *
 * Scope Fase 1:
 *   §1     — Tujuan dan Cakupan Fitur
 *   §2.1   — Standar Dokumen PDF: Ukuran Kertas dan Margin
 *   §10    — Constraint dan Dependency Implementasi (Canonical Filename)
 *   §10.1  — Komponen yang Wajib Dipertahankan
 *   §10.2  — Dependency Distribusi
 */

// ─── §2.1 Ukuran Kertas dan Margin ──────────────────────────────────────────

/**
 * Pilihan ukuran kertas yang wajib tersedia pada proses ekspor PDF (§2.1).
 * Setiap data yang diekspor dari sistem ke dalam format PDF posyandu
 * wajib menggunakan ukuran kertas A4 atau A5.
 */
export type UkuranKertasPdf = "A4" | "A5";

export const UKURAN_KERTAS_PDF = ["A4", "A5"] as const;

/**
 * Validator ukuran kertas PDF (§2.1).
 */
export function isValidUkuranKertasPdf(value: unknown): value is UkuranKertasPdf {
  return typeof value === "string" && (value === "A4" || value === "A5");
}

/**
 * Representasi margin dokumen PDF dalam satuan milimeter (§2.1).
 */
export interface MarginPdf {
  top: number;
  right: number;
  bottom: number;
  left: number;
  unit: "mm";
}

/**
 * Representasi margin dalam PostScript points (1 mm = 72 / 25.4 pt ≈ 2.834645669 pt).
 */
export interface MarginPdfPoints {
  top: number;
  right: number;
  bottom: number;
  left: number;
  unit: "pt";
}

/**
 * Dimensi standar ISO 216 untuk kertas dokumen PDF.
 */
export interface DimensiKertasPdf {
  widthMm: number;
  heightMm: number;
  widthPt: number;
  heightPt: number;
}

/**
 * Faktor konversi 1 milimeter ke PostScript points: 72 pt / 25.4 mm.
 */
export const MM_TO_POINTS = 72 / 25.4;

/**
 * Dimensi standar kertas A4 dan A5:
 * - A4: 210 mm x 297 mm (595.28 pt x 841.89 pt)
 * - A5: 148 mm x 210 mm (419.53 pt x 595.28 pt)
 */
export const STANDAR_DIMENSI_KERTAS_PDF: Record<UkuranKertasPdf, DimensiKertasPdf> = {
  A4: {
    widthMm: 210,
    heightMm: 297,
    widthPt: Number((210 * MM_TO_POINTS).toFixed(2)),
    heightPt: Number((297 * MM_TO_POINTS).toFixed(2)),
  },
  A5: {
    widthMm: 148,
    heightMm: 210,
    widthPt: Number((148 * MM_TO_POINTS).toFixed(2)),
    heightPt: Number((210 * MM_TO_POINTS).toFixed(2)),
  },
};

/**
 * Standar Margin PDF Posyandu (§2.1):
 * - Margin PDF untuk ukuran A4 wajib menggunakan 20 mm pada seluruh sisi.
 * - Margin PDF untuk ukuran A5 wajib menggunakan 15 mm pada seluruh sisi.
 */
export const STANDAR_MARGIN_PDF: Record<UkuranKertasPdf, MarginPdf> = {
  A4: {
    top: 20,
    right: 20,
    bottom: 20,
    left: 20,
    unit: "mm",
  },
  A5: {
    top: 15,
    right: 15,
    bottom: 15,
    left: 15,
    unit: "mm",
  },
};

/**
 * Mengambil spesifikasi margin PDF untuk ukuran kertas tertentu (§2.1).
 */
export function getMarginPdf(ukuran: UkuranKertasPdf): MarginPdf {
  if (!isValidUkuranKertasPdf(ukuran)) {
    throw new Error(
      `Ukuran kertas tidak valid: '${String(ukuran)}'. Hanya ukuran kertas A4 atau A5 yang diperbolehkan (§2.1).`,
    );
  }
  return STANDAR_MARGIN_PDF[ukuran];
}

/**
 * Mengambil spesifikasi margin PDF dalam satuan points untuk engine render PDF.
 */
export function getMarginPdfPoints(ukuran: UkuranKertasPdf): MarginPdfPoints {
  const marginMm = getMarginPdf(ukuran);
  return {
    top: Number((marginMm.top * MM_TO_POINTS).toFixed(2)),
    right: Number((marginMm.right * MM_TO_POINTS).toFixed(2)),
    bottom: Number((marginMm.bottom * MM_TO_POINTS).toFixed(2)),
    left: Number((marginMm.left * MM_TO_POINTS).toFixed(2)),
    unit: "pt",
  };
}

/**
 * Kontrak Opsi Ekspor PDF (§2.1):
 * Pilihan ukuran kertas A4/A5 harus tersedia pada saat proses ekspor PDF.
 */
export interface KontrakEksporPdf {
  ukuran_kertas: UkuranKertasPdf;
}

// ─── §10 Constraint dan Dependency Implementasi (Canonical Filename) ────────

import { DEFAULT_RW_CODES, RW_CODE_REGEX } from "@/lib/wilayah-config";

/**
 * Nilai RW yang valid secara dinamis: kode numerik 2 digit "01" hingga "99".
 * `NILAI_RW_VALID` dipertahankan sebagai daftar fallback default awal (RW 01–05).
 */
export type NilaiRwValid = string;

export const NILAI_RW_VALID = DEFAULT_RW_CODES;

/**
 * Validator nilai RW valid dinamis ("01" – "99").
 */
export function isValidRw(rw: unknown): rw is NilaiRwValid {
  return typeof rw === "string" && RW_CODE_REGEX.test(rw.trim());
}

/**
 * Normalisasi dan resolusi nilai RW dari sumber string atau objek `jadwal_posyandu.rw`.
 * Jika string berupa angka 1 digit (mis. "1" - "9"), dinormalisasi menjadi 2 digit padded ("01" - "09").
 * Melemparkan error jika bukan kode 2 digit yang valid ("01" - "99").
 */
export function resolveRwFromJadwalPosyandu(
  source: string | { rw: string },
): NilaiRwValid {
  const rawRw = typeof source === "string" ? source : source?.rw;
  if (!rawRw || typeof rawRw !== "string") {
    throw new Error(
      "Nilai RW pada jadwal_posyandu tidak valid atau kosong (§10 & §10.2).",
    );
  }

  const trimmed = rawRw.trim();
  if (!/^\d{1,2}$/.test(trimmed)) {
    throw new Error(
      `Nilai RW '${rawRw}' tidak valid (§10). Nilai RW wajib berupa angka 2 digit antara 01 hingga 99.`,
    );
  }
  const padded = trimmed.padStart(2, "0");

  if (!isValidRw(padded)) {
    throw new Error(
      `Nilai RW '${rawRw}' tidak valid (§10). Nilai RW wajib berupa angka 2 digit antara 01 hingga 99.`,
    );
  }

  return padded;
}

/**
 * Pola Regex untuk memeriksa Canonical Filename PDF (§10):
 * Format canonical: Posyandu_Sida_Mukti_RW_{rw}.pdf
 * dengan {rw} adalah kode RW 2 digit dinamis (01–99).
 */
export const CANONICAL_PDF_FILENAME_REGEX =
  /^Posyandu_Sida_Mukti_(RW_(0[1-9]|[1-9]\d)|Semua_RW)\.pdf$/;

/**
 * Membentuk nama file PDF canonical berdasarkan nilai RW (§10).
 * Pola nama file canonical adalah: Posyandu_Sida_Mukti_RW_{rw}.pdf
 *
 * Contoh:
 *   formatCanonicalPdfFilename("01") => "Posyandu_Sida_Mukti_RW_01.pdf"
 *   formatCanonicalPdfFilename("06") => "Posyandu_Sida_Mukti_RW_06.pdf"
 */
export function formatCanonicalPdfFilename(
  rwInput: NilaiRwValid | string | { rw: string },
): string {
  const validRw =
    typeof rwInput === "object"
      ? resolveRwFromJadwalPosyandu(rwInput)
      : typeof rwInput === "string"
        ? resolveRwFromJadwalPosyandu(rwInput)
        : rwInput;

  return `Posyandu_Sida_Mukti_RW_${validRw}.pdf`;
}

/**
 * Pola Regex untuk memeriksa filename PDF Daftar Warga Belum Melakukan Skrining:
 * Format: Daftar_Warga_Belum_Melakukan_Skrining_(RW_(0[1-9]|[1-9]\d)|Semua_RW)_\d{4}\.pdf
 */
export const DAFTAR_WARGA_BELUM_SKRINING_FILENAME_REGEX =
  /^Daftar_Warga_Belum_Melakukan_Skrining_(RW_(0[1-9]|[1-9]\d)|Semua_RW)_\d{4}\.pdf$/;

/**
 * Membentuk nama file PDF untuk Daftar Warga Belum Melakukan Skrining:
 * Pola: Daftar_Warga_Belum_Melakukan_Skrining_RW_{rw}_{tahun}.pdf
 * Contoh: "Daftar_Warga_Belum_Melakukan_Skrining_RW_05_2026.pdf"
 */
export function formatFilenameWargaBelumSkrining(
  rwInput: NilaiRwValid | string | { rw: string },
  yearInput?: number | string,
): string {
  const rawStr = typeof rwInput === "object" ? rwInput.rw : String(rwInput);
  const rwClean = rawStr.replace(/\D/g, "").padStart(2, "0");
  const validRw = resolveRwFromJadwalPosyandu(rwClean);

  const year =
    yearInput ||
    new Intl.DateTimeFormat("id-ID", {
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date());

  return `Daftar_Warga_Belum_Melakukan_Skrining_RW_${validRw}_${year}.pdf`;
}

/**
 * Membentuk nama file PDF untuk Daftar Warga Belum Melakukan Skrining Semua RW:
 * Pola: Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_{tahun}.pdf
 * Contoh: "Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_2026.pdf"
 */
export function formatFilenameWargaBelumSkriningSemuaRw(
  yearInput?: number | string,
): string {
  const year =
    yearInput ||
    new Intl.DateTimeFormat("id-ID", {
      year: "numeric",
      timeZone: "Asia/Jakarta",
    }).format(new Date());

  return `Daftar_Warga_Belum_Melakukan_Skrining_Semua_RW_${year}.pdf`;
}

/**
 * Pola Regex untuk memeriksa filename PDF Jadwal Posyandu:
 * Format: Jadwal_Posyandu.pdf
 */
export const JADWAL_POSYANDU_FILENAME = "Jadwal_Posyandu.pdf" as const;
export const JADWAL_POSYANDU_FILENAME_REGEX = /^Jadwal_Posyandu\.pdf$/;

/**
 * Pola Regex untuk memeriksa filename PDF Tugas Kader Posyandu:
 * Format: Tugas_Kader_Posyandu_Sida_Mukti.pdf
 */
export const TUGAS_KADER_FILENAME = "Tugas_Kader_Posyandu_Sida_Mukti.pdf" as const;
export const TUGAS_KADER_FILENAME_REGEX = /^Tugas_Kader_Posyandu_Sida_Mukti\.pdf$/;

/**
 * Memeriksa apakah sebuah nama file mematuhi format canonical PDF (§10).
 */
export function isCanonicalPdfFilename(filename: string): boolean {
  return (
    CANONICAL_PDF_FILENAME_REGEX.test(filename) ||
    DAFTAR_WARGA_BELUM_SKRINING_FILENAME_REGEX.test(filename) ||
    JADWAL_POSYANDU_FILENAME_REGEX.test(filename) ||
    TUGAS_KADER_FILENAME_REGEX.test(filename)
  );
}

/**
 * Melakukan parse pada canonical filename dan mengembalikan nilai RW jika valid (§10).
 */
export function parseCanonicalPdfFilename(
  filename: string,
): { rw: NilaiRwValid } | null {
  const match = filename.match(CANONICAL_PDF_FILENAME_REGEX);
  if (match && match[2]) {
    return { rw: match[2] as NilaiRwValid };
  }
  const matchWarga = filename.match(DAFTAR_WARGA_BELUM_SKRINING_FILENAME_REGEX);
  if (matchWarga && matchWarga[2]) {
    return { rw: matchWarga[2] as NilaiRwValid };
  }
  return null;
}

/**
 * Membentuk nama file PDF canonical untuk kondisi Semua RW.
 * Pola nama file: Posyandu_Sida_Mukti_Semua_RW.pdf
 */
export function formatCanonicalPdfFilenameSemuaRw(): string {
  return "Posyandu_Sida_Mukti_Semua_RW.pdf";
}

/**
 * Tipe tahap alur ekspor PDF (§10):
 * `PDF generation → download → distribution`.
 */
export type AlurEksporPdf = "generation" | "download" | "distribution";

/**
 * Memvalidasi kepatuhan canonical filename pada seluruh alur (§10):
 * Filename canonical tersebut wajib digunakan secara konsisten pada seluruh alur:
 *   PDF generation → download → distribution.
 * Proses download dan distribution tidak boleh menghasilkan atau mengganti filename dengan pola lain.
 */
export function assertCanonicalPdfFilenameFlow(
  filename: string,
  alur: AlurEksporPdf,
): void {
  if (!isCanonicalPdfFilename(filename)) {
    throw new Error(
      `Pelanggaran canonical filename pada alur '${alur}': ` +
      `'${filename}' tidak sesuai pola canonical 'Posyandu_Sida_Mukti_RW_{rw}.pdf' (§10). ` +
      `Proses download dan distribution tidak boleh menghasilkan atau mengganti filename dengan pola lain.`,
    );
  }
}

// ─── §10.2 Dependency Distribusi dan Fallback ────────────────────────────────

/**
 * Tipe metode distribusi PDF yang didukung (§7 & §10.2).
 */
export type MetodeDistribusiPdf = "whatsapp" | "unduh";

/**
 * Tipe kondisi/status pemicu fallback distribusi Web Share API (§9 & §10.2):
 * - `SUCCESS`: Proses sharing/unduh berhasil.
 * - `API_NOT_SUPPORTED`: Browser/perangkat tidak mendukung Web Share API (`navigator.share`).
 * - `SHARE_FAILED`: Eksekusi Web Share API gagal / tidak merespons (mis. error rejection non-cancel).
 * - `USER_CANCELLED`: Pembatalan oleh pengguna (tidak memicu fallback otomatis sesuai §9.2).
 */
export type KondisiDistribusiPdf =
  | "SUCCESS"
  | "API_NOT_SUPPORTED"
  | "SHARE_FAILED"
  | "USER_CANCELLED";

/**
 * Kontrak dependency distribusi (§10.2):
 * - Distribusi dokumen melalui WhatsApp pada mobile/tablet bergantung pada Web Share API (`navigator.share`).
 * - Ketentuan sistem penamaan file ekspor otomatis bergantung pada `jadwal_posyandu.rw`.
 * - Pola penamaan file konsisten dengan nilai RW pada jadwal: Posyandu_Sida_Mukti_RW_{rw}.pdf.
 * - Fallback wajib tersedia untuk kondisi API tidak didukung maupun kondisi eksekusi WhatsApp gagal/tidak merespons.
 */
export interface KontrakDependencyDistribusi {
  readonly dependOnWebShareApi: true;
  readonly rwDependencyField: "jadwal_posyandu.rw";
  readonly canonicalPattern: "Posyandu_Sida_Mukti_RW_{rw}.pdf";
  readonly validRwValues: readonly NilaiRwValid[];
  readonly fallbackRequiredConditions: readonly ["API_NOT_SUPPORTED", "SHARE_FAILED"];
}

export const KONTRAK_DEPENDENCY_DISTRIBUSI: KontrakDependencyDistribusi = {
  dependOnWebShareApi: true,
  rwDependencyField: "jadwal_posyandu.rw",
  canonicalPattern: "Posyandu_Sida_Mukti_RW_{rw}.pdf",
  validRwValues: NILAI_RW_VALID,
  fallbackRequiredConditions: ["API_NOT_SUPPORTED", "SHARE_FAILED"],
};

// ─── §3. Struktur Identitas dan Header Dokumen ──────────────────────────────

/**
 * Urutan elemen bagian atas dokumen PDF posyandu (§3.1).
 * Bagian atas dokumen wajib disusun secara berurutan:
 * 1. Identitas instansi.
 * 2. Alamat instansi.
 * 3. Garis pemisah.
 * 4. Judul dokumen dinamis.
 */
export const URUTAN_ELEMEN_BAGIAN_ATAS = [
  "identitas_instansi",
  "alamat_instansi",
  "garis_pemisah",
  "judul_dokumen",
] as const;

export type ElemenBagianAtas = (typeof URUTAN_ELEMEN_BAGIAN_ATAS)[number];

/**
 * Identitas Instansi (§3.2):
 * - Teks identitas instansi wajib: "POSYANDU SIDA MUKTI"
 * - Identitas instansi harus ditampilkan dengan ukuran besar.
 * - Identitas instansi wajib menggunakan font Roboto Bold.
 * - Elemen identitas instansi harus diposisikan rata tengah.
 */
export const IDENTITAS_INSTANSI = "POSYANDU SIDA MUKTI" as const;

/**
 * Alamat Instansi (§3.3):
 * - Alamat harus ditempatkan di bawah identitas instansi.
 * - Teks alamat wajib: "Majasari, Bukateja, Purbalingga, 53382"
 * - Susunan identitas instansi, alamat, garis pemisah, dan judul dokumen
 *   pada bagian atas harus rata tengah.
 */
export const ALAMAT_INSTANSI = "Majasari, Bukateja, Purbalingga, 53382" as const;

/**
 * Standar Tipografi Header & Identitas Dokumen PDF (§3.2, §3.3, §3.4, §3.5):
 * - Identitas instansi: font Roboto Bold, ukuran besar, rata tengah.
 * - Alamat instansi: rata tengah, di bawah identitas instansi.
 * - Garis pemisah: di bawah alamat, batas antara identitas dan judul.
 * - Judul dokumen: font Roboto Bold, ukuran sedang, rata tengah, di bawah garis pemisah.
 */
export const STANDAR_HEADER_PDF = {
  identitas: {
    teks: IDENTITAS_INSTANSI,
    fontFamily: "Roboto",
    fontWeight: "bold", // Roboto Bold (§3.2)
    ukuran: "besar",
    fontSizePt: 18,
    textAlign: "center", // Rata tengah (§3.2 & §3.3)
  },
  alamat: {
    teks: ALAMAT_INSTANSI,
    fontFamily: "Roboto",
    fontSizePt: 10,
    textAlign: "center", // Rata tengah (§3.3)
  },
  garis_pemisah: {
    posisi: "di bawah alamat instansi",
    fungsi: "batas antara bagian identitas instansi dan bagian judul dokumen",
    borderTop: "1.5pt solid #1f2937",
    lebar: "100%",
  },
  judul: {
    fontFamily: "Roboto",
    fontWeight: "bold", // Roboto Bold (§3.5)
    ukuran: "sedang",
    fontSizePt: 13,
    textAlign: "center", // Rata tengah (§3.5)
    posisi: "di bawah garis pemisah",
  },
} as const;

// ─── §4. Isi Utama Dokumen ──────────────────────────────────────────────────

/**
 * Tipe struktur isi utama dokumen PDF posyandu (§4.1):
 * Isi utama dokumen bersifat fleksibel dan menyesuaikan kebutuhan informasi:
 * - teks
 * - daftar
 * - tabel
 */
export type TipeIsiUtamaPdf = "teks" | "daftar" | "tabel";

export interface IsiUtamaTeks {
  tipe: "teks";
  konten: string | string[];
}

export interface IsiUtamaDaftar {
  tipe: "daftar";
  items: string[];
  jenis?: "bullet" | "nomor";
}

export interface IsiUtamaTabel {
  tipe: "tabel";
  headers: string[];
  rows: (string | number)[][];
  alignCols?: ("left" | "center" | "right")[];
}

export type IsiUtamaPdf = IsiUtamaTeks | IsiUtamaDaftar | IsiUtamaTabel;

/**
 * Standar Ketentuan Tabel Dokumen PDF (§4.2):
 * Apabila isi utama menggunakan tabel, tabel wajib memenuhi:
 * - Menggunakan border tunggal.
 * - Border menggunakan ketebalan 1px.
 * - Border menggunakan warna gelap.
 * - Teks pada header tabel wajib dicetak tebal.
 * - Header tabel harus memiliki pembeda visual yang jelas dari baris data melalui format teks tebal tersebut.
 */
export const STANDAR_TABEL_PDF = {
  borderStyle: "tunggal", // single border (border-collapse: collapse)
  borderWidth: "1px",
  borderColor: "#1f2937", // Gelap (Tailwind gray-800 / dark color)
  headerFontWeight: "bold", // Teks pada header tabel wajib dicetak tebal
  headerBackground: "#e5e7eb", // Pembeda visual jelas (#f3f4f6 / #e5e7eb)
} as const;

// ─── §5. Informasi Tempat, Tanggal, dan Nama Bidan ──────────────────────────

/**
 * Posisi Informasi Ekspor (§5.1):
 * Pada bagian bawah kanan isi dokumen, sistem wajib menampilkan informasi ekspor.
 */
export const POSISI_INFORMASI_EKSPOR = "bawah_kanan" as const;

/**
 * Format tanggal ekspor dinamis sesuai waktu proses ekspor (§5.2).
 * Format lokal Indonesia (id-ID) Asia/Jakarta: mis. "9 September 2026".
 */
export function formatTanggalEkspor(waktu?: Date | string | number): string {
  const dateObj = waktu ? new Date(waktu) : new Date();
  if (isNaN(dateObj.getTime())) {
    throw new Error("Waktu ekspor tidak valid untuk format tanggal (§5.2).");
  }
  const formatter = new Intl.DateTimeFormat("id-ID", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Jakarta",
  });
  return formatter.format(dateObj);
}

/**
 * Membentuk baris tempat dan tanggal ekspor (§5.2):
 * Baris tempat dan tanggal ekspor wajib menggunakan format:
 *   “Majasari, [Tanggal menyesuaikan waktu ekspor]”
 */
export function formatBarisTempatTanggalEkspor(
  waktu?: Date | string | number,
): string {
  const tanggalFormatted = formatTanggalEkspor(waktu);
  return `Majasari, ${tanggalFormatted}`;
}

/**
 * Struktur data informasi ekspor tempat, tanggal, dan nama_bidan (§5.1 & §5.2).
 */
export interface InformasiEksporPdf {
  posisi: typeof POSISI_INFORMASI_EKSPOR;
  baris_tempat_tanggal: string; // “Majasari, [Tanggal]”
  nama_bidan: string; // Dinamis mengikuti data bidan di sistem
  waktu_ekspor: Date;
}

/**
 * Helper pembentukan informasi ekspor lengkap (§5.1 & §5.2).
 */
export function createInformasiEkspor(
  nama_bidan: string,
  waktu?: Date | string | number,
): InformasiEksporPdf {
  const cleanNamaBidan = typeof nama_bidan === "string" ? nama_bidan.trim() : "";
  if (!cleanNamaBidan) {
    throw new Error(
      "nama_bidan wajib disertakan dan tidak boleh kosong (§5.2).",
    );
  }
  const dateObj = waktu ? new Date(waktu) : new Date();
  return {
    posisi: POSISI_INFORMASI_EKSPOR,
    baris_tempat_tanggal: formatBarisTempatTanggalEkspor(dateObj),
    nama_bidan: cleanNamaBidan,
    waktu_ekspor: dateObj,
  };
}

// ─── Kontrak Lengkap Komposisi Dokumen PDF Posyandu (§3, §4, §5) ───────────

/**
 * Kontrak Dokumen PDF Posyandu yang memenuhi seluruh struktur §2, §3, §4, dan §5:
 * - Ukuran kertas: A4 atau A5 (§2.1)
 * - Header: Identitas instansi, Alamat, Garis Pemisah, Judul Dinamis (§3)
 * - Isi utama: teks, daftar, atau tabel (§4)
 * - Informasi ekspor: Majasari, [Tanggal], nama_bidan di bawah kanan (§5)
 */
export interface DokumenPdfPosyandu {
  ukuran_kertas: UkuranKertasPdf;
  judul_dokumen: string;
  /** Subjudul / filter dokumen, mis. "Semua RW" atau "RW 01" (opsional, ditampilkan di bawah judul) */
  subjudul?: string;
  /** Keterangan periode dokumen, mis. "September 2026" (opsional, ditampilkan di bawah judul) */
  periode?: string;
  /** Layout varian dokumen: 'standar' (default) | 'tugas_kader' | 'warga_belum_skrining' | 'jadwal_posyandu' */
  layout?: "standar" | "tugas_kader" | "warga_belum_skrining" | "jadwal_posyandu";
  isi_utama: IsiUtamaPdf;
  nama_bidan: string;
  waktu_ekspor?: Date | string | number;
}

/**
 * Validator Dokumen PDF Posyandu.
 */
export function validateDokumenPdf(doc: unknown): DokumenPdfPosyandu {
  if (!doc || typeof doc !== "object") {
    throw new Error("Objek dokumen PDF tidak valid.");
  }
  const d = doc as Partial<DokumenPdfPosyandu>;

  if (!d.ukuran_kertas || !isValidUkuranKertasPdf(d.ukuran_kertas)) {
    throw new Error(
      `Ukuran kertas tidak valid. Hanya 'A4' atau 'A5' yang diperbolehkan (§2.1).`,
    );
  }

  if (!d.judul_dokumen || typeof d.judul_dokumen !== "string" || !d.judul_dokumen.trim()) {
    throw new Error(
      "Judul dokumen wajib berupa teks non-kosong yang dinamis (§3.5).",
    );
  }

  if (!d.isi_utama || typeof d.isi_utama !== "object" || !("tipe" in d.isi_utama)) {
    throw new Error("Isi utama dokumen wajib didefinisikan (§4.1).");
  }

  const tipe = d.isi_utama.tipe;
  if (tipe !== "teks" && tipe !== "daftar" && tipe !== "tabel") {
    throw new Error(
      `Tipe isi utama '${String(tipe)}' tidak didukung. Pilihan valid: 'teks', 'daftar', atau 'tabel' (§4.1).`,
    );
  }

  if (tipe === "tabel") {
    const tbl = d.isi_utama as IsiUtamaTabel;
    if (!Array.isArray(tbl.headers) || tbl.headers.length === 0) {
      throw new Error("Tabel wajib memiliki setidaknya satu header kolom (§4.2).");
    }
    if (!Array.isArray(tbl.rows)) {
      throw new Error("Baris tabel (rows) wajib berupa array (§4.2).");
    }
  }

  if (!d.nama_bidan || typeof d.nama_bidan !== "string" || !d.nama_bidan.trim()) {
    throw new Error(
      "nama_bidan wajib bersifat dinamis mengikuti data bidan di sistem (§5.2).",
    );
  }

  let judulClean = d.judul_dokumen.trim();
  let subjudulClean = typeof d.subjudul === "string" && d.subjudul.trim() ? d.subjudul.trim() : undefined;

  // Jika judul memuat format filter di sebelah kanan (mis. "DAFTAR WARGA BELUM MELAKUKAN SKRINING - RW 01")
  const matchWargaTitle = judulClean.match(/^(DAFTAR WARGA BELUM MELAKUKAN SKRINING)\s*-\s*(.+)$/i);
  if (matchWargaTitle) {
    judulClean = matchWargaTitle[1]!.trim();
    if (!subjudulClean) {
      subjudulClean = formatSubjudulRwWargaBelumSkrining(matchWargaTitle[2]!.trim());
    }
  } else if (d.layout === "warga_belum_skrining" && !subjudulClean) {
    subjudulClean = "Semua RW";
  }

  return {
    ukuran_kertas: d.ukuran_kertas,
    judul_dokumen: judulClean,
    subjudul: subjudulClean,
    periode: typeof d.periode === "string" && d.periode.trim() ? d.periode.trim() : undefined,
    layout: d.layout,
    isi_utama: d.isi_utama,
    nama_bidan: d.nama_bidan.trim(),
    waktu_ekspor: d.waktu_ekspor,
  };
}

/**
 * Mendeteksi apakah dokumen merupakan dokumen Tugas Kader (Daftar pembagian tugas kader).
 * Menggunakan layout 'tugas_kader' atau header tabel yang memuat 'meja pelayanan'.
 */
export function isTugasKaderDokumen(doc: DokumenPdfPosyandu): boolean {
  if (doc.layout === "tugas_kader") return true;
  if (doc.layout === "standar" || doc.layout === "warga_belum_skrining" || doc.layout === "jadwal_posyandu") return false;

  if (
    doc.isi_utama?.tipe === "tabel" &&
    Array.isArray(doc.isi_utama.headers) &&
    doc.isi_utama.headers.some((h) => {
      const lower = String(h).toLowerCase();
      return lower.includes("meja pelayanan") || lower === "tugas / meja pelayanan";
    })
  ) {
    return true;
  }
  return false;
}

/**
 * Helper untuk memformat subjudul filter RW pada dokumen Warga Belum Skrining.
 * Format dinamis: "Semua RW", "RW 01", "RW 02", "RW 03", "RW 04", atau "RW 05".
 */
export function formatSubjudulRwWargaBelumSkrining(rw?: string | null): string {
  if (!rw || rw.trim() === "" || rw.toUpperCase() === "SEMUA" || rw.toUpperCase() === "SEMUA RW") {
    return "Semua RW";
  }
  const digits = rw.replace(/\D/g, "");
  if (digits) {
    return `RW ${digits.padStart(2, "0")}`;
  }
  return rw.trim();
}

/**
 * Mendeteksi apakah dokumen merupakan dokumen Warga Belum Melakukan Skrining.
 */
export function isWargaBelumSkriningDokumen(doc: DokumenPdfPosyandu): boolean {
  if (doc.layout === "warga_belum_skrining") return true;
  if (doc.layout === "standar" || doc.layout === "tugas_kader" || doc.layout === "jadwal_posyandu") return false;

  const upper = doc.judul_dokumen?.toUpperCase() || "";
  if (upper.includes("WARGA BELUM MELAKUKAN SKRINING")) {
    return !doc.periode || upper.includes(" -");
  }
  return false;
}

/**
 * Mendeteksi apakah dokumen merupakan dokumen Jadwal Posyandu.
 * Menggunakan layout 'jadwal_posyandu', judul dokumen 'Jadwal Posyandu', atau tabel jadwal posyandu.
 */
export function isJadwalPosyanduDokumen(doc: DokumenPdfPosyandu): boolean {
  if (doc.layout === "jadwal_posyandu") return true;
  if (doc.layout === "standar" || doc.layout === "tugas_kader" || doc.layout === "warga_belum_skrining") return false;

  const upper = doc.judul_dokumen?.trim().toUpperCase() || "";
  if (upper === "JADWAL POSYANDU" || upper.startsWith("JADWAL POSYANDU")) {
    return true;
  }

  if (
    doc.isi_utama?.tipe === "tabel" &&
    Array.isArray(doc.isi_utama.headers) &&
    doc.isi_utama.headers.some((h) => String(h).toUpperCase().includes("JAM OPERASIONAL"))
  ) {
    return true;
  }

  return false;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

/**
 * Sanitasi string NIK agar hanya menampilkan digit angka murni (§10.1 & Data Hygiene).
 * Menghapus anotasi teks seperti '(NIK Sementara)' dan karakter non-digit lainnya.
 */
export function sanitizeNik(nik: unknown): string {
  if (typeof nik === "number") {
    if (!Number.isSafeInteger(nik) || nik < 0) return "-";
    return String(nik);
  }
  if (typeof nik !== "string" || !nik.trim()) return "-";
  const cleaned = nik.replace(/\D/g, "");
  return cleaned.length > 0 ? cleaned : "-";
}

/**
 * Memformat teks jenis kelamin menjadi Title Case ("Perempuan" atau "Laki-Laki")
 * untuk tampilan dokumen PDF Posyandu.
 */
export function formatJenisKelaminPdf(val: unknown): string {
  if (val === null || val === undefined) return "-";
  const str = String(val).trim();
  if (!str || str === "-") return "-";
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

/**
 * Generator HTML Layout Dokumen PDF Posyandu.
 * Menghasilkan markup HTML mandiri dengan CSS print yang mematuhi:
 * - Ukuran kertas & margin: A4 (20mm) atau A5 (15mm) (§2.1)
 * - Urutan elemen atas:
 *   1. Identitas Instansi: "POSYANDU SIDA MUKTI" (besar, Roboto Bold, rata tengah) (§3.1, §3.2)
 *   2. Alamat Instansi: "Majasari, Bukateja, Purbalingga, 53382" (rata tengah) (§3.1, §3.3)
 *   3. Garis pemisah (§3.1, §3.4)
 *   4. Judul dokumen dinamis (sedang, Roboto Bold, rata tengah) (§3.1, §3.5)
 * - Isi utama dokumen: teks, daftar, atau tabel (§4.1)
 *   - Ketentuan tabel: border tunggal 1px warna gelap, teks header tebal (§4.2)
 * - Bagian bawah kanan:
 *   - "Majasari, [Tanggal]" dinamis (§5.1, §5.2)
 *   - nama_bidan dinamis (§5.2)
 */
export function generateHtmlDokumenPdf(input: DokumenPdfPosyandu): string {
  const doc = validateDokumenPdf(input);
  const isTugasKader = isTugasKaderDokumen(doc);
  const isWargaBelumSkrining = isWargaBelumSkriningDokumen(doc);
  const isJadwalPosyandu = isJadwalPosyanduDokumen(doc);
  const marginMm = STANDAR_MARGIN_PDF[doc.ukuran_kertas].top;
  const barisTempatTanggal = formatBarisTempatTanggalEkspor(doc.waktu_ekspor);

  // Render Isi Utama
  let isiHtml = "";
  if (doc.isi_utama.tipe === "teks") {
    const paragraphs = Array.isArray(doc.isi_utama.konten)
      ? doc.isi_utama.konten
      : [doc.isi_utama.konten];
    isiHtml = paragraphs
      .map(
        (p) =>
          `<p style="margin: 0 0 12px 0; line-height: 1.6; text-align: justify;">${escapeHtml(p)}</p>`,
      )
      .join("\n");
  } else if (doc.isi_utama.tipe === "daftar") {
    const tag = doc.isi_utama.jenis === "nomor" ? "ol" : "ul";
    const items = doc.isi_utama.items
      .map((item) => `<li style="margin-bottom: 6px;">${escapeHtml(item)}</li>`)
      .join("\n");
    isiHtml = `<${tag} style="padding-left: 24px; line-height: 1.5; margin: 0 0 16px 0;">\n${items}\n</${tag}>`;
  } else if (doc.isi_utama.tipe === "tabel") {
    const { headers, rows, alignCols } = doc.isi_utama;
    const isA4 = doc.ukuran_kertas === "A4";
    const thPadding = isA4 ? "5px 3.5px" : "3px 2.5px";
    const tdPadding = isA4 ? "4px 3.5px" : "2.5px 2.5px";
    const tableFontSize = isA4
      ? (headers.length >= 6 ? "8.5pt" : "9.5pt")
      : (headers.length >= 6 ? "6.5pt" : "7.5pt");

    const colCount = headers.length;
    let colgroupHtml = "";
    if (colCount === 7) {
      const colWidths = isA4
        ? ["4.5%", "18%", "27%", "12.5%", "7.5%", "12.5%", "18%"]
        : ["5.5%", "18%", "26.5%", "13.5%", "8%", "12.5%", "16%"];
      colgroupHtml = `<colgroup>${colWidths.map((w) => `<col style="width: ${w};">`).join("")}</colgroup>`;
    } else if (colCount === 6) {
      const colWidths = isA4
        ? ["5.5%", "19.5%", "33.5%", "14.5%", "7.5%", "19.5%"]
        : ["6%", "20%", "32%", "14.5%", "7.5%", "20%"];
      colgroupHtml = `<colgroup>${colWidths.map((w) => `<col style="width: ${w};">`).join("")}</colgroup>`;
    } else if (colCount === 9) {
      const colWidths = isA4
        ? ["4.5%", "21%", "14.5%", "10%", "6.5%", "9.5%", "14.5%", "9.5%", "10%"]
        : ["5%", "21%", "14%", "10%", "6.5%", "9.5%", "14%", "10%", "10%"];
      colgroupHtml = `<colgroup>${colWidths.map((w) => `<col style="width: ${w};">`).join("")}</colgroup>`;
    } else if (colCount === 5) {
      const colWidths = ["8%", "18%", "28%", "28%", "18%"];
      colgroupHtml = `<colgroup>${colWidths.map((w) => `<col style="width: ${w};">`).join("")}</colgroup>`;
    } else if (colCount === 4) {
      const colWidths = ["8%", "34%", "34%", "24%"];
      colgroupHtml = `<colgroup>${colWidths.map((w) => `<col style="width: ${w};">`).join("")}</colgroup>`;
    } else if (colCount === 3) {
      const colWidths = ["10%", "45%", "45%"];
      colgroupHtml = `<colgroup>${colWidths.map((w) => `<col style="width: ${w};">`).join("")}</colgroup>`;
    }

    const theadThs = headers
      .map((h) => {
        const colHeader = h?.trim().toUpperCase() || "";
        const isNowrap =
          colHeader === "NO" ||
          colHeader === "NO." ||
          colHeader === "NIK" ||
          colHeader === "RT/RW" ||
          colHeader === "DOMISILI" ||
          colHeader === "NO. KK" ||
          colHeader === "NO KK" ||
          colHeader === "JENIS KELAMIN" ||
          colHeader === "JK" ||
          colHeader === "TGL. LAHIR" ||
          colHeader === "TGL LAHIR" ||
          colHeader === "TANGGAL LAHIR" ||
          colHeader === "STATUS" ||
          colHeader === "STATUS KEAKTIFAN";
        const nowrapCss = isNowrap ? "white-space: nowrap;" : "";
        return `<th style="border: 1px solid #1f2937; padding: ${thPadding}; font-weight: 700; text-align: center; vertical-align: middle; background-color: #e5e7eb; ${nowrapCss} word-break: break-word; overflow-wrap: break-word;">${escapeHtml(h)}</th>`;
      })
      .join("\n");

    const tbodyRows = rows
      .map((row) => {
        const tds = row
          .map((cell, i) => {
            const colHeader = headers[i]?.trim().toUpperCase() || "";
            const isNikCol = colHeader === "NIK";
            const isJkCol = colHeader === "JENIS KELAMIN" || colHeader === "JK";
            const displayCell = isNikCol
              ? sanitizeNik(cell)
              : isJkCol
                ? formatJenisKelaminPdf(cell)
                : cell;
            const rawAlign = isTugasKader ? "center" : alignCols?.[i];
            const align =
              rawAlign === "left" || rawAlign === "center" || rawAlign === "right"
                ? rawAlign
                : "center";

            const isNamaCol = colHeader === "NAMA" || colHeader === "NAMA WARGA";
            const isNowrapCol = !isNamaCol;

            const nowrapCss = isNowrapCol
              ? "white-space: nowrap; font-variant-numeric: tabular-nums;"
              : "word-break: break-word; overflow-wrap: break-word; hyphens: auto;";

            return `<td style="border: 1px solid #1f2937; padding: ${tdPadding}; text-align: ${align}; vertical-align: middle; ${nowrapCss}">${escapeHtml(String(displayCell))}</td>`;
          })
          .join("");
        return `<tr style="page-break-inside: avoid; break-inside: avoid;">${tds}</tr>`;
      })
      .join("\n");

    isiHtml = `
      <table class="pdf-table" style="width: 100%; border-collapse: collapse; border: 1px solid #1f2937; font-size: ${tableFontSize}; margin-bottom: 16px; table-layout: fixed; line-height: 1.35;">
        ${colgroupHtml}
        <thead>
          <tr>
            ${theadThs}
          </tr>
        </thead>
        <tbody>
          ${tbodyRows}
        </tbody>
      </table>
    `;
  }

  return `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <title>${escapeHtml(doc.judul_dokumen)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Roboto:wght@400;700&display=swap" rel="stylesheet">
  <style>
    @page {
      size: ${doc.ukuran_kertas};
      margin: ${marginMm}mm;
      @top-left { content: ""; }
      @top-center { content: ""; }
      @top-right { content: ""; }
      @bottom-left { content: ""; }
      @bottom-center { content: ""; }
      @bottom-right { content: ""; }
    }
    * {
      box-sizing: border-box;
    }
    body {
      font-family: 'Roboto', -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif;
      margin: 0;
      padding: 0;
      color: #111827;
      background-color: #ffffff;
      font-size: 11pt;
      line-height: 1.5;
    }
    .pdf-container {
      width: 100%;
      padding: 0;
      display: flex;
      flex-direction: column;
      min-height: 100%;
    }
    /* §3.1, §3.2, §3.3, §3.4, §3.5 Header Elements */
    .header-identitas {
      font-family: 'Roboto', sans-serif;
      font-weight: 700;
      font-size: 18pt;
      text-align: center;
      text-transform: uppercase;
      margin: 0 0 4px 0;
      letter-spacing: 0.5px;
    }
    .header-alamat {
      font-family: 'Roboto', sans-serif;
      font-size: 10pt;
      text-align: center;
      color: #374151;
      margin: 0 0 10px 0;
    }
    .header-separator {
      border: none;
      border-top: 1.5px solid #1f2937;
      margin: 0 0 16px 0;
    }
    .header-judul {
      font-family: 'Roboto', sans-serif;
      font-weight: 700;
      font-size: 13pt;
      text-align: center;
      margin: 0 0 6px 0;
    }
    .header-subjudul {
      font-family: 'Roboto', sans-serif;
      font-weight: normal;
      font-size: 11pt;
      text-align: center;
      color: #374151;
      margin: 0 0 4px 0;
    }
    .header-periode {
      font-family: 'Roboto', sans-serif;
      font-size: 10pt;
      text-align: center;
      color: #374151;
      margin: 0 0 16px 0;
    }
    .header-tanggal {
      font-family: 'Roboto', sans-serif;
      font-size: 10pt;
      text-align: center;
      color: #374151;
      margin: 0 0 16px 0;
    }
    /* §4.1 & §4.2 Isi Utama */
    .isi-utama {
      flex: 1 0 auto;
      margin-bottom: 24px;
    }
    /* Table styles & Print pagination rules */
    table.pdf-table, table {
      page-break-inside: auto;
    }
    thead {
      display: table-header-group;
    }
    tbody {
      display: table-row-group;
    }
    tr {
      page-break-inside: avoid;
      break-inside: avoid;
    }
    /* §5.1 & §5.2 Informasi Tempat, Tanggal, dan Nama Bidan */
    .footer-ekspor-container {
      display: flex;
      justify-content: flex-end;
      margin-top: 24px;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .footer-ekspor-box {
      min-width: 220px;
      text-align: left;
    }
    .footer-tempat-tanggal {
      font-size: 10.5pt;
      margin-bottom: 60px;
    }
    .footer-nama-bidan {
      font-size: 10.5pt;
      font-weight: 700;
      border-bottom: 1px solid #1f2937;
      display: inline-block;
      padding-bottom: 2px;
    }
    /* Aturan Cetak Khusus (@media print) */
    @media print {
      html, body {
        width: 100%;
        height: auto;
        margin: 0;
        padding: 0;
        background-color: #ffffff;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .pdf-container {
        display: block !important;
        min-height: 0 !important;
        height: auto !important;
      }
      .isi-utama {
        display: block !important;
        flex: none !important;
        margin-bottom: 16px;
      }
      .footer-ekspor-container {
        display: flex !important;
        justify-content: flex-end !important;
        margin-top: 24px;
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
      thead {
        display: table-header-group !important;
      }
      tr {
        page-break-inside: avoid !important;
        break-inside: avoid !important;
      }
    }
  </style>
</head>
<body>
  <div class="pdf-container">
    <!-- 1. Identitas Instansi (§3.1 & §3.2) -->
    <div class="header-identitas" id="identitas-instansi">${IDENTITAS_INSTANSI}</div>

    <!-- 2. Alamat Instansi (§3.1 & §3.3) -->
    <div class="header-alamat" id="alamat-instansi">${ALAMAT_INSTANSI}</div>

    <!-- 3. Garis Pemisah (§3.1 & §3.4) -->
    <hr class="header-separator" id="garis-pemisah" />

    <!-- 4. Judul Dokumen Dinamis (§3.1 & §3.5) -->
    <div class="header-judul" id="judul-dokumen">${escapeHtml(doc.judul_dokumen)}</div>
    ${isWargaBelumSkrining ? `
    <div class="header-subjudul" id="subjudul-dokumen" style="margin-bottom: 16px;">${escapeHtml(doc.subjudul || "Semua RW")} | <span id="tempat-tanggal-ekspor">${escapeHtml(formatTanggalEkspor(doc.waktu_ekspor))}</span></div>
    ` : `
    ${doc.subjudul ? `<div class="header-subjudul" id="subjudul-dokumen">${escapeHtml(doc.subjudul)}</div>` : ''}
    ${doc.periode ? `<div class="header-periode" id="periode-dokumen">${escapeHtml(doc.periode)}</div>` : ''}
    ${(isTugasKader || isJadwalPosyandu) ? `<div class="header-tanggal" id="tempat-tanggal-ekspor">${escapeHtml(formatTanggalEkspor(doc.waktu_ekspor))}</div>` : ''}
    `}

    <!-- Isi Utama Dokumen (§4.1 & §4.2) -->
    <div class="isi-utama" id="isi-utama">
      ${isiHtml}
    </div>

    ${(!isTugasKader && !isWargaBelumSkrining && !isJadwalPosyandu) ? `
    <!-- Informasi Tempat, Tanggal, dan Nama Bidan (§5.1 & §5.2) -->
    <div class="footer-ekspor-container" id="informasi-ekspor-container">
      <div class="footer-ekspor-box">
        <div class="footer-tempat-tanggal" id="tempat-tanggal-ekspor">${escapeHtml(barisTempatTanggal)}</div>
        <div class="footer-nama-bidan" id="nama-bidan-ekspor">${escapeHtml(doc.nama_bidan)}</div>
      </div>
    </div>
    ` : ''}
  </div>
</body>
</html>`;
}

// ─── PDF 1.4 Binary Generator (ISO 32000-1 Compliant) ───────────────────────

function escapePdfText(text: string): string {
  return text
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/…/g, "...")
    .replace(/[^\x20-\x7E]/g, " ");
}

/**
 * Standar Adobe Type 1 Font Metrics (AFM) untuk Helvetica-Bold (ASCII 32–126).
 * Nilai per karakter dalam 1/1000 unit em.
 */
export const HELVETICA_BOLD_WIDTHS: readonly number[] = [
  278, 333, 474, 556, 556, 889, 722, 278, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611,
  975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556,
  278, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611,
  611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584,
];

/**
 * Standar Adobe Type 1 Font Metrics (AFM) untuk Helvetica (Regular) (ASCII 32–126).
 * Nilai per karakter dalam 1/1000 unit em.
 */
export const HELVETICA_REGULAR_WIDTHS: readonly number[] = [
  278, 278, 355, 556, 556, 889, 667, 222, 333, 333, 389, 584, 278, 333, 278, 278,
  556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556,
  1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778,
  667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556,
  222, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556,
  556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584,
];

export function getTextWidth(text: string, fontSize: number, isBold = false): number {
  let units = 0;
  const widths = isBold ? HELVETICA_BOLD_WIDTHS : HELVETICA_REGULAR_WIDTHS;
  const defaultUnit = isBold ? 600 : 500;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code >= 32 && code <= 126) {
      units += widths[code - 32]!;
    } else if (code === 8216 || code === 8217) {
      units += isBold ? 278 : 222;
    } else if (code === 8220 || code === 8221) {
      units += isBold ? 474 : 355;
    } else if (code === 8211 || code === 8212) {
      units += 556;
    } else if (code === 8230) {
      units += 889;
    } else {
      units += defaultUnit;
    }
  }
  return (units * fontSize) / 1000;
}

/**
 * Memotong teks agar muat dalam lebar maksimal (dalam pt) dengan elipsis "..."
 */
export function truncatePdfText(text: string, maxPt: number, fontSize: number, isBold = false): string {
  if (getTextWidth(text, fontSize, isBold) <= maxPt) return text;
  const ellipsisWidth = getTextWidth("...", fontSize, isBold);
  let t = text;
  while (t.length > 0 && getTextWidth(t, fontSize, isBold) + ellipsisWidth > maxPt) {
    t = t.slice(0, -1);
  }
  return t + "...";
}

/**
 * Membungkus teks ke dalam baris-baris terpisah (auto-wrap & word-break)
 * agar setiap baris muat penuh dalam batas lebar kolom tanpa memotong garis / overflow.
 */
export function wrapPdfText(
  text: string,
  maxPt: number,
  fontSize: number,
  isBold = false
): string[] {
  if (!text || text.trim() === "") return ["-"];
  const trimmed = text.trim();
  if (getTextWidth(trimmed, fontSize, isBold) <= maxPt) {
    return [trimmed];
  }

  // Pisahkan kata berdasarkan spasi (word wrap)
  const rawWords = trimmed.split(/\s+/);
  const words: string[] = [];

  // Jika suatu kata lebih lebar dari maxPt, lakukan word-break (pecah karakter per karakter)
  for (const w of rawWords) {
    if (getTextWidth(w, fontSize, isBold) <= maxPt) {
      words.push(w);
    } else {
      let segment = "";
      for (const ch of w) {
        if (getTextWidth(segment + ch, fontSize, isBold) <= maxPt) {
          segment += ch;
        } else {
          if (segment.length > 0) {
            words.push(segment);
          }
          segment = ch;
        }
      }
      if (segment.length > 0) {
        words.push(segment);
      }
    }
  }

  const lines: string[] = [];
  let currentLine = "";

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (getTextWidth(candidate, fontSize, isBold) <= maxPt) {
      currentLine = candidate;
    } else {
      if (currentLine) {
        lines.push(currentLine);
      }
      currentLine = word;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines.length > 0 ? lines : [trimmed];
}

/**
 * Menghasilkan berkas PDF biner valid (PDF 1.4) dari objek DokumenPdfPosyandu.
 * Mematuhi ISO 32000-1 tanpa dependensi native / eksternal:
 * - Ukuran kertas A4 (20mm) atau A5 (15mm) (§2.1)
 * - Urutan elemen atas: Identitas Instansi, Alamat Instansi, Garis Pemisah, Judul Dokumen (§3.1-§3.5)
 * - Isi utama tabel: border tunggal 1px gelap (#1f2937), header tebal (§4.2)
 * - Bagian bawah kanan: "Majasari, [Tanggal]" dan nama_bidan dengan garis bawah (§5.1, §5.2)
 */
export function generatePdfBinary(input: DokumenPdfPosyandu): Uint8Array {
  const doc = validateDokumenPdf(input);
  const isTugasKader = isTugasKaderDokumen(doc);
  const isWargaBelumSkrining = isWargaBelumSkriningDokumen(doc);
  const isJadwalPosyandu = isJadwalPosyanduDokumen(doc);
  const isA4 = doc.ukuran_kertas === "A4";
  const pageWidth = isA4 ? 595.28 : 419.53;
  const pageHeight = isA4 ? 841.89 : 595.28;
  const margin = isA4 ? 56.69 : 42.52; // 20mm vs 15mm
  const contentWidth = pageWidth - 2 * margin;

  const pagesStreams: string[][] = [[]];
  let currentPageIdx = 0;

  const getStream = () => pagesStreams[currentPageIdx]!;

  const drawText = (
    text: string,
    x: number,
    y: number,
    font: "/F1" | "/F2",
    fontSize: number,
    r = 0.07,
    g = 0.09,
    b = 0.15
  ) => {
    getStream().push(
      `BT ${font} ${fontSize} Tf ${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} rg ${x.toFixed(2)} ${y.toFixed(2)} Td (${escapePdfText(text)}) Tj ET`
    );
  };

  const drawLine = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    width = 1,
    r = 0.12,
    g = 0.16,
    b = 0.22
  ) => {
    getStream().push(
      `${width.toFixed(2)} w ${r.toFixed(2)} ${g.toFixed(2)} ${b.toFixed(2)} RG ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`
    );
  };

  const drawRect = (x: number, y: number, w: number, h: number, fill = false, stroke = true) => {
    getStream().push(`${x.toFixed(2)} ${y.toFixed(2)} ${w.toFixed(2)} ${h.toFixed(2)} re`);
    if (fill && stroke) getStream().push("B");
    else if (fill) getStream().push("f");
    else if (stroke) getStream().push("S");
  };

  const drawHeaderBlock = (yStart: number): number => {
    let y = yStart;
    // 1. Identitas Instansi (§3.2): "POSYANDU SIDA MUKTI"
    const identitasTeks = "POSYANDU SIDA MUKTI";
    const identitasFontSize = isA4 ? 18 : 15;
    const identitasWidth = getTextWidth(identitasTeks, identitasFontSize, true);
    const identitasX = (pageWidth - identitasWidth) / 2;
    drawText(identitasTeks, identitasX, y, "/F1", identitasFontSize, 0.07, 0.09, 0.15);

    y -= isA4 ? 18 : 15;

    // 2. Alamat Instansi (§3.3): "Majasari, Bukateja, Purbalingga, 53382"
    const alamatTeks = "Majasari, Bukateja, Purbalingga, 53382";
    const alamatFontSize = isA4 ? 10 : 8.5;
    const alamatWidth = getTextWidth(alamatTeks, alamatFontSize, false);
    const alamatX = (pageWidth - alamatWidth) / 2;
    drawText(alamatTeks, alamatX, y, "/F2", alamatFontSize, 0.22, 0.25, 0.32);

    y -= 12;

    // 3. Garis Pemisah (§3.4): 1.5pt solid
    drawLine(margin, y, margin + contentWidth, y, 1.5, 0.12, 0.16, 0.22);

    y -= 20;

    // 4. Judul Dokumen Dinamis (§3.5): Roboto Bold, sedang
    const judulTeks = doc.judul_dokumen;
    const judulFontSize = isA4 ? 13 : 11.5;
    const judulWidth = getTextWidth(judulTeks, judulFontSize, true);
    const judulX = (pageWidth - judulWidth) / 2;
    drawText(judulTeks, judulX, y, "/F1", judulFontSize, 0.07, 0.09, 0.15);

    if (isWargaBelumSkrining) {
      y -= isA4 ? 16 : 14;

      // 4b. Subjudul Filter RW & Tanggal Dinamis (2 baris: Judul + Keterangan) (§ layout Warga Belum Skrining)
      const subjudulTeks = `${doc.subjudul || "Semua RW"} | ${formatTanggalEkspor(doc.waktu_ekspor)}`;
      const subjudulFontSize = isA4 ? 11 : 9.5;
      const subjudulWidth = getTextWidth(subjudulTeks, subjudulFontSize, false);
      const subjudulX = (pageWidth - subjudulWidth) / 2;
      drawText(subjudulTeks, subjudulX, y, "/F2", subjudulFontSize, 0.22, 0.25, 0.32);

      y -= isA4 ? 20 : 16;
    } else {
      y -= (isTugasKader || isJadwalPosyandu) ? 16 : 20;

      // 5. Periode Dokumen dinamis (optional)
      if (doc.periode) {
        const periodeTeks = doc.periode;
        const periodeFontSize = isA4 ? 10 : 8.5;
        const periodeWidth = getTextWidth(periodeTeks, periodeFontSize, false);
        const periodeX = (pageWidth - periodeWidth) / 2;
        drawText(periodeTeks, periodeX, y, "/F2", periodeFontSize, 0.22, 0.25, 0.32);
        y -= isA4 ? 16 : 14;
      }

      if (isTugasKader || isJadwalPosyandu) {
        // Posisi Tanggal tepat di bawah teks judul (§ penyesuaian layout Tugas Kader & Jadwal Posyandu)
        const tempatTanggalTeks = formatTanggalEkspor(doc.waktu_ekspor);
        const tanggalFontSize = isA4 ? 10 : 8.5;
        const tanggalWidth = getTextWidth(tempatTanggalTeks, tanggalFontSize, false);
        const tanggalX = (pageWidth - tanggalWidth) / 2;
        drawText(tempatTanggalTeks, tanggalX, y, "/F2", tanggalFontSize, 0.22, 0.25, 0.32);
        y -= isA4 ? 20 : 16;
      }
    }

    return y;
  };

  let currentY = drawHeaderBlock(pageHeight - margin - 15);
  const footerSafetyMargin = (isTugasKader || isWargaBelumSkrining || isJadwalPosyandu) ? (isA4 ? 30 : 20) : (isA4 ? 110 : 80);

  // Render Isi Utama (§4.1, §4.2)
  if (doc.isi_utama.tipe === "tabel") {
    const headers = doc.isi_utama.headers;
    const rows = doc.isi_utama.rows;
    const alignCols = doc.isi_utama.alignCols;
    const numCols = headers.length;

    const colWidths: number[] = [];
    if (numCols === 7) {
      if (isA4) {
        // No | NIK | Nama | Jenis Kelamin | RT/RW | Domisili | No. KK
        const colRatios = [0.045, 0.180, 0.270, 0.125, 0.075, 0.125, 0.180];
        for (let i = 0; i < 7; i++) colWidths.push(contentWidth * colRatios[i]!);
      } else {
        const colRatios = [0.055, 0.180, 0.265, 0.135, 0.080, 0.125, 0.160];
        for (let i = 0; i < 7; i++) colWidths.push(contentWidth * colRatios[i]!);
      }
    } else if (numCols === 6) {
      if (isA4) {
        // No | NIK | Nama | Jenis Kelamin | RT/RW | No. KK
        const colRatios = [0.050, 0.185, 0.325, 0.135, 0.085, 0.220];
        for (let i = 0; i < 6; i++) colWidths.push(contentWidth * colRatios[i]!);
      } else {
        const colRatios = [0.055, 0.185, 0.340, 0.140, 0.090, 0.190];
        for (let i = 0; i < 6; i++) colWidths.push(contentWidth * colRatios[i]!);
      }
    } else if (numCols === 9) {
      if (isA4) {
        const colRatios = [0.045, 0.210, 0.145, 0.100, 0.065, 0.095, 0.145, 0.095, 0.100];
        for (let i = 0; i < 9; i++) colWidths.push(contentWidth * colRatios[i]!);
      } else {
        const colRatios = [0.050, 0.210, 0.140, 0.100, 0.065, 0.095, 0.140, 0.100, 0.100];
        for (let i = 0; i < 9; i++) colWidths.push(contentWidth * colRatios[i]!);
      }
    } else if (numCols === 3) {
      const colRatios = [0.10, 0.45, 0.45];
      for (let i = 0; i < 3; i++) {
        colWidths.push(contentWidth * colRatios[i]!);
      }
    } else if (numCols === 5) {
      const colRatios = [0.08, 0.18, 0.28, 0.28, 0.18];
      for (let i = 0; i < 5; i++) {
        colWidths.push(contentWidth * colRatios[i]!);
      }
    } else if (numCols === 4) {
      const colRatios = [0.08, 0.34, 0.34, 0.24];
      for (let i = 0; i < 4; i++) {
        colWidths.push(contentWidth * colRatios[i]!);
      }
    } else {
      const eq = contentWidth / numCols;
      for (let i = 0; i < numCols; i++) {
        colWidths.push(eq);
      }
    }

    const headerHeight = isA4 ? 24 : 18;
    const baseRowHeight = isA4 ? 22 : 16.5;
    const baseFontSize = isA4 ? (numCols >= 6 ? 8.5 : 9) : (numCols >= 6 ? 5 : 6.5);
    const lineHeight = isA4 ? 10.5 : 7.5;
    const paddingY = isA4 ? 4 : 3;

    const drawTableHeader = () => {
      currentY -= headerHeight;
      let curX = margin;
      getStream().push("0.90 0.91 0.92 rg 0.12 0.16 0.22 RG 1.00 w");
      drawRect(margin, currentY, contentWidth, headerHeight, true, true);

      for (let i = 0; i < numCols; i++) {
        const colW = colWidths[i]!;
        if (i > 0) {
          drawLine(curX, currentY, curX, currentY + headerHeight, 1.0, 0.12, 0.16, 0.22);
        }
        const hText = String(headers[i]);
        const hFontSize = isA4 ? (numCols >= 6 ? 9 : 9.5) : (numCols >= 6 ? 5.5 : 7);
        const hLines = hText.includes("\n")
          ? hText.split("\n")
          : wrapPdfText(hText, colW - (isA4 ? 8 : 4), hFontSize, true);
        if (hLines.length === 1) {
          const line = hLines[0]!;
          const hTextW = getTextWidth(line, hFontSize, true);
          const textX = curX + (colW - hTextW) / 2;
          const textY = currentY + (headerHeight - hFontSize) / 2 + 1.5;
          drawText(line, textX, textY, "/F1", hFontSize, 0.07, 0.09, 0.15);
        } else {
          const hLineSpacing = hFontSize * 1.15;
          const totalH = hLines.length * hLineSpacing;
          const startY = currentY + (headerHeight - totalH) / 2 + hLineSpacing - 1;
          hLines.forEach((l, lIdx) => {
            const lw = getTextWidth(l, hFontSize, true);
            const lx = curX + (colW - lw) / 2;
            const ly = startY - lIdx * hLineSpacing;
            drawText(l, lx, ly, "/F1", hFontSize, 0.07, 0.09, 0.15);
          });
        }
        curX += colW;
      }
    };

    drawTableHeader();

    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx]!;

      // 1. Pra-hitung pembungkusan teks (auto-wrap & word-break) untuk setiap cell pada baris ini
      const rowCellData = row.map((rawVal, cIdx) => {
        const colW = colWidths[cIdx]!;
        const colHeader = headers[cIdx]?.trim().toUpperCase() || "";
        const isNikCol = colHeader === "NIK";
        const isJkCol = colHeader === "JENIS KELAMIN" || colHeader === "JK";
        const cellTextRaw = isNikCol
          ? sanitizeNik(rawVal)
          : isJkCol
            ? formatJenisKelaminPdf(rawVal)
            : String(rawVal ?? "-");
        // Padding horizontal dirapatkan agar efisien dan muat 1 baris
        const cellPadding = isA4 ? (cIdx === 0 ? 1.5 : 2.5) : (cIdx === 0 ? 1.0 : 1.8);
        const maxCellWidth = Math.max(8, colW - cellPadding * 2);

        const isNamaCol = colHeader === "NAMA" || colHeader === "NAMA WARGA";

        let cellFontSize = baseFontSize;
        let lines: string[];

        if (isNamaCol) {
          lines = wrapPdfText(cellTextRaw, maxCellWidth, cellFontSize, false);
          // Jika baris lebih dari 2 dan font masih bisa diturunkan sedikit agar lebih proporsional
          if (lines.length > 2 && cellFontSize > (isA4 ? 7.0 : 4.2)) {
            cellFontSize = isA4 ? 7.5 : 4.5;
            lines = wrapPdfText(cellTextRaw, maxCellWidth, cellFontSize, false);
          }
        } else {
          // Kolom selain "Nama" WAJIB tetap berada dalam satu baris (single line / no wrap)
          // Rapatkan ukuran font secara halus jika teks melebihi ruang sel agar tidak memotong baris
          while (
            getTextWidth(cellTextRaw, cellFontSize, false) > maxCellWidth &&
            cellFontSize > (isA4 ? 5.5 : 3.5)
          ) {
            cellFontSize -= 0.2;
          }
          lines = [cellTextRaw];
        }

        return {
          lines,
          cellFontSize,
          colW,
          cellPadding,
          align: isTugasKader ? "center" : (alignCols?.[cIdx] || "center"),
        };
      });

      const maxLinesInRow = Math.max(1, ...rowCellData.map((d) => d.lines.length));
      const thisRowHeight = Math.max(baseRowHeight, maxLinesInRow * lineHeight + paddingY * 2);

      // Periksa sisa ruang untuk baris data + footer
      if (currentY - thisRowHeight < margin + footerSafetyMargin) {
        pagesStreams.push([]);
        currentPageIdx++;
        currentY = pageHeight - margin - 20;
        drawTableHeader();
      }

      currentY -= thisRowHeight;
      let curX = margin;

      getStream().push("0.12 0.16 0.22 RG 1.00 w");
      drawRect(margin, currentY, contentWidth, thisRowHeight, false, true);

      for (let cIdx = 0; cIdx < numCols; cIdx++) {
        const { lines, cellFontSize, colW, cellPadding, align } = rowCellData[cIdx]!;
        if (cIdx > 0) {
          drawLine(curX, currentY, curX, currentY + thisRowHeight, 1.0, 0.12, 0.16, 0.22);
        }

        const numLines = lines.length;
        // Penyelarasan vertikal sempurna: garis dasar teks pertama dihitung dari titik tengah cell
        const baseline0 =
          currentY + thisRowHeight / 2 + ((numLines - 1) * lineHeight) / 2 - 0.35 * cellFontSize;

        for (let lIdx = 0; lIdx < numLines; lIdx++) {
          const line = lines[lIdx]!;
          const lineW = getTextWidth(line, cellFontSize, false);
          let textX = curX + (colW - lineW) / 2;
          if (align === "left") textX = curX + cellPadding;
          else if (align === "right") textX = curX + colW - lineW - cellPadding;

          const lineY = baseline0 - lIdx * lineHeight;
          drawText(line, textX, lineY, "/F2", cellFontSize, 0.07, 0.09, 0.15);
        }

        curX += colW;
      }
    }
  } else if (doc.isi_utama.tipe === "daftar") {
    const items = doc.isi_utama.items;
    const isNum = doc.isi_utama.jenis === "nomor";
    const listFontSize = isA4 ? 10.5 : 9;
    const listLineHeight = isA4 ? 15 : 12.5;
    const maxListWidth = contentWidth - 20;
    for (let i = 0; i < items.length; i++) {
      // Gunakan ASCII "- " agar lolos encoding WinAnsi / escapePdfText tanpa mojibake
      const bullet = isNum ? `${i + 1}. ` : "- ";
      const wrappedLines = wrapPdfText(bullet + String(items[i] ?? ""), maxListWidth, listFontSize, false);
      for (const line of wrappedLines) {
        if (currentY - listLineHeight < margin + footerSafetyMargin) {
          pagesStreams.push([]);
          currentPageIdx++;
          currentY = pageHeight - margin - 20;
        }
        currentY -= listLineHeight;
        drawText(line, margin + 15, currentY, "/F2", listFontSize);
      }
      currentY -= 4;
    }
  } else if (doc.isi_utama.tipe === "teks") {
    const paragraphs = Array.isArray(doc.isi_utama.konten)
      ? doc.isi_utama.konten
      : [doc.isi_utama.konten];
    const textFontSize = isA4 ? 10.5 : 9;
    const textLineHeight = isA4 ? 15 : 12.5;
    for (const p of paragraphs) {
      const wrappedLines = wrapPdfText(String(p ?? ""), contentWidth, textFontSize, false);
      for (const line of wrappedLines) {
        if (currentY - textLineHeight < margin + footerSafetyMargin) {
          pagesStreams.push([]);
          currentPageIdx++;
          currentY = pageHeight - margin - 20;
        }
        currentY -= textLineHeight;
        drawText(line, margin, currentY, "/F2", textFontSize);
      }
      currentY -= 6;
    }
  }

  if (!isTugasKader && !isWargaBelumSkrining && !isJadwalPosyandu) {
    // 6. Informasi Tempat, Tanggal, dan Nama Bidan (§5.1, §5.2)
    const sigBlockNeeded = isA4 ? 95 : 70;
    if (currentY - sigBlockNeeded < margin) {
      pagesStreams.push([]);
      currentPageIdx++;
      currentY = pageHeight - margin - 20;
    }
    currentY -= isA4 ? 35 : 24;

    const tempatTanggalTeks = formatBarisTempatTanggalEkspor(doc.waktu_ekspor);

    const footerWidth = isA4 ? 200 : 150;
    const footerX = margin + contentWidth - footerWidth;
    const footerFontSize = isA4 ? 10 : 8;

    drawText(tempatTanggalTeks, footerX, currentY, "/F2", footerFontSize, 0.07, 0.09, 0.15);

    currentY -= isA4 ? 48 : 36; // Ruang tanda tangan

    const namaBidanTeks = doc.nama_bidan;
    const namaBidanFontSize = isA4 ? 10.5 : 8.5;
    drawText(namaBidanTeks, footerX, currentY, "/F1", namaBidanFontSize, 0.07, 0.09, 0.15);

    const namaBidanWidth = getTextWidth(namaBidanTeks, namaBidanFontSize, true);
    drawLine(footerX, currentY - 2, footerX + namaBidanWidth, currentY - 2, 1, 0.12, 0.16, 0.22);
  }

  // Komposisi Struktur PDF
  const totalPages = pagesStreams.length;
  const fontBoldObjId = 3 + 2 * totalPages;
  const fontRegObjId = 4 + 2 * totalPages;
  const totalObjects = 4 + 2 * totalPages;

  const objects: Record<number, string> = {};
  const pageObjIds: number[] = [];
  for (let p = 0; p < totalPages; p++) {
    pageObjIds.push(3 + p);
  }

  objects[1] = `1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj`;
  objects[2] = `2 0 obj\n<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${totalPages} >>\nendobj`;

  for (let p = 0; p < totalPages; p++) {
    const pageId = 3 + p;
    const contentId = 3 + totalPages + p;
    objects[pageId] = `${pageId} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] /Resources << /Font << /F1 ${fontBoldObjId} 0 R /F2 ${fontRegObjId} 0 R >> >> /Contents ${contentId} 0 R >>\nendobj`;

    const streamBody = pagesStreams[p]!.join("\n");
    const streamLen = streamBody.length;
    objects[contentId] = `${contentId} 0 obj\n<< /Length ${streamLen} >>\nstream\n${streamBody}\nendstream\nendobj`;
  }

  objects[fontBoldObjId] = `${fontBoldObjId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj`;
  objects[fontRegObjId] = `${fontRegObjId} 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj`;

  let pdfStr = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
  const offsets: number[] = [0];

  for (let i = 1; i <= totalObjects; i++) {
    offsets[i] = pdfStr.length;
    pdfStr += objects[i] + "\n";
  }

  const xrefOffset = pdfStr.length;
  let xref = `xref\n0 ${totalObjects + 1}\n0000000000 65535 f \n`;

  for (let i = 1; i <= totalObjects; i++) {
    const off = String(offsets[i]).padStart(10, "0");
    xref += `${off} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${totalObjects + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  pdfStr += xref + trailer;

  // Konversi string binary ke Uint8Array (universal browser & nodejs)
  const bytes = new Uint8Array(pdfStr.length);
  for (let i = 0; i < pdfStr.length; i++) {
    bytes[i] = pdfStr.charCodeAt(i) & 0xff;
  }

  return bytes;
}

/**
 * Menghasilkan Blob PDF biner valid (application/pdf).
 */
export function generatePdfBlob(input: DokumenPdfPosyandu): Blob {
  const bytes = generatePdfBinary(input);
  return new Blob([bytes as unknown as BlobPart], { type: "application/pdf" });
}

// ─── §6. Proses Ekspor PDF ──────────────────────────────────────────────────

/**
 * §6.1 Pemicu Ekspor:
 * Proses ekspor PDF dilakukan melalui tombol:
 * “Ekspor PDF”
 */
export const LABEL_PEMICU_EKSPOR = "Ekspor PDF" as const;
export const LABEL_PEMICU_EKSPOR_PDF = "Ekspor PDF" as const;

/**
 * §6.2 Pilihan Ekspor:
 * Ketika tombol “Ekspor PDF” diklik, sistem harus menampilkan:
 * - pilihan ukuran kertas A4;
 * - pilihan ukuran kertas A5; dan
 * - tombol aksi berbentuk dropdown.
 */
export const PILIHAN_UKURAN_KERTAS_EKSPOR = ["A4", "A5"] as const;

/**
 * Daftar elemen pilihan ekspor yang wajib ditampilkan saat tombol "Ekspor PDF" diklik (§6.2).
 */
export const ELEMEN_PILIHAN_EKSPOR = [
  "pilihan_ukuran_kertas_a4",
  "pilihan_ukuran_kertas_a5",
  "tombol_aksi_dropdown",
] as const;

export type ElemenPilihanEkspor = (typeof ELEMEN_PILIHAN_EKSPOR)[number];

/**
 * Representasi item aksi pada dropdown aksi ekspor PDF (§6.2).
 * Dipersiapkan untuk menerima opsi distribusi (WhatsApp) dan opsi Unduh pada Fase 4 (§7).
 */
export interface ItemAksiDropdownEkspor {
  id: string;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
}

/**
 * State pilihan ekspor PDF (§6.1 & §6.2).
 */
export interface StatePilihanEksporPdf {
  /**
   * Status apakah panel pilihan ekspor (A4, A5, dropdown) sedang ditampilkan (§6.2).
   */
  isPilihanDitampilkan: boolean;

  /**
   * Pilihan ukuran kertas aktif: "A4" atau "A5" (§6.2 & §2.1).
   */
  ukuranKertasDipilih: UkuranKertasPdf;

  /**
   * Status keterbukaan tombol aksi berbentuk dropdown (§6.2).
   */
  isDropdownOpen: boolean;
}

/**
 * Initial state pilihan ekspor PDF (§6.1 & §6.2).
 * Standar awal: pilihan belum ditampilkan (sebelum tombol diklik), ukuran default A4 (§2.1), dropdown tertutup.
 */
export const INITIAL_STATE_PILIHAN_EKSPOR: StatePilihanEksporPdf = {
  isPilihanDitampilkan: false,
  ukuranKertasDipilih: "A4",
  isDropdownOpen: false,
};

/**
 * Validator dan normalizer state pilihan ekspor PDF (§6.1 & §6.2).
 */
export function validatePilihanEksporPdf(
  input: Partial<StatePilihanEksporPdf>,
): StatePilihanEksporPdf {
  const ukuran = input.ukuranKertasDipilih ?? "A4";
  if (!isValidUkuranKertasPdf(ukuran)) {
    throw new Error(
      `Pilihan ukuran kertas '${String(ukuran)}' tidak valid. Hanya 'A4' dan 'A5' yang diperbolehkan (§6.2).`,
    );
  }

  return {
    isPilihanDitampilkan: Boolean(input.isPilihanDitampilkan),
    ukuranKertasDipilih: ukuran,
    isDropdownOpen: Boolean(input.isDropdownOpen),
  };
}

/**
 * Helper transisi state ketika tombol "Ekspor PDF" diklik (§6.1 & §6.2).
 * Mengaktifkan tampilan pilihan ukuran kertas A4, A5, dan tombol aksi dropdown.
 */
export function togglePilihanEksporState(
  currentState: StatePilihanEksporPdf,
): StatePilihanEksporPdf {
  const nextOpen = !currentState.isPilihanDitampilkan;
  return {
    ...currentState,
    isPilihanDitampilkan: nextOpen,
    // Jika panel ditutup, tutup juga dropdown aksi
    isDropdownOpen: nextOpen ? currentState.isDropdownOpen : false,
  };
}

/**
 * Helper transisi state ketika ukuran kertas dipilih (§6.2).
 */
export function pilihUkuranKertasState(
  currentState: StatePilihanEksporPdf,
  ukuran: UkuranKertasPdf,
): StatePilihanEksporPdf {
  if (!isValidUkuranKertasPdf(ukuran)) {
    throw new Error(
      `Ukuran kertas '${String(ukuran)}' tidak valid. Pilihan harus 'A4' atau 'A5' (§6.2).`,
    );
  }
  return {
    ...currentState,
    ukuranKertasDipilih: ukuran,
  };
}

/**
 * Helper transisi state untuk membuka/menutup tombol aksi berbentuk dropdown (§6.2).
 */
export function toggleDropdownAksiState(
  currentState: StatePilihanEksporPdf,
): StatePilihanEksporPdf {
  if (!currentState.isPilihanDitampilkan) {
    throw new Error(
      "Tombol aksi dropdown tidak dapat dibuka sebelum tombol 'Ekspor PDF' diklik (§6.2).",
    );
  }
  return {
    ...currentState,
    isDropdownOpen: !currentState.isDropdownOpen,
  };
}

// ─── §7. Opsi Distribusi dan Penyimpanan File ───────────────────────────────

/**
 * §7.1 Opsi WhatsApp:
 * - Dropdown aksi harus menyediakan opsi untuk membagikan dokumen ke WhatsApp.
 * - Label/aksi “WhatsApp” merupakan pemicu native share sheet.
 */
export const ID_AKSI_WHATSAPP = "whatsapp" as const;
export const LABEL_AKSI_WHATSAPP = "WhatsApp" as const;

export const AKSI_DISTRIBUSI_WHATSAPP: ItemAksiDropdownEkspor = {
  id: ID_AKSI_WHATSAPP,
  label: LABEL_AKSI_WHATSAPP,
};

/**
 * §7.2 Opsi Unduh:
 * - Dropdown aksi juga harus menyediakan opsi untuk mengunduh dokumen sebagai file PDF.
 * - File PDF yang diunduh harus tersedia secara lokal pada perangkat sehingga dapat digunakan oleh bidan.
 */
export const ID_AKSI_UNDUH = "unduh" as const;
export const LABEL_AKSI_UNDUH = "Unduh PDF" as const;
export const LABEL_AKSI_UNDUH_ALTERNATIF = "Unduh" as const;

export const AKSI_UNDUH_PDF: ItemAksiDropdownEkspor = {
  id: ID_AKSI_UNDUH,
  label: LABEL_AKSI_UNDUH,
};

/**
 * Daftar item aksi standar pada dropdown aksi ekspor PDF (§7.1 & §7.2).
 * Menyediakan opsi WhatsApp dan opsi Unduh PDF.
 */
export const DEFAULT_AKSI_DROPDOWN_EKSPOR: readonly ItemAksiDropdownEkspor[] = [
  AKSI_DISTRIBUSI_WHATSAPP,
  AKSI_UNDUH_PDF,
];

/**
 * Pendeteksi perangkat mobile atau tablet (§7.1).
 * Web Share API digunakan pada perangkat mobile dan tablet.
 */
export function isMobileOrTabletDevice(userAgent?: string): boolean {
  let ua = userAgent;
  if (!ua && typeof navigator !== "undefined") {
    ua = navigator.userAgent || "";
  }
  if (!ua) return false;

  const mobileTabletRegex =
    /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Tablet|Mobile/i;
  const isMatch = mobileTabletRegex.test(ua);

  // iPad on iOS 13+ detection (Desktop mode reporting Macintosh but with touch points)
  if (
    !isMatch &&
    typeof navigator !== "undefined" &&
    navigator.maxTouchPoints &&
    navigator.maxTouchPoints > 1
  ) {
    if (/Macintosh/i.test(ua)) {
      return true;
    }
  }

  return isMatch;
}

/**
 * Memeriksa apakah Web Share API (`navigator.share`) tersedia pada browser/perangkat saat ini (§7.1).
 */
export function canUseWebShareApi(data?: ShareData): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function") return false;
  if (data && typeof navigator.canShare === "function") {
    try {
      return navigator.canShare(data);
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Helper pembuatan File PDF dengan canonical filename terverifikasi (§7.1, §7.2, §10).
 */
export function createPdfFile(
  content: BlobPart[] | Blob | string,
  filename: string,
): File {
  assertCanonicalPdfFilenameFlow(filename, "distribution");
  const parts: BlobPart[] = Array.isArray(content) ? content : [content];
  return new File(parts, filename, { type: "application/pdf" });
}

/**
 * Parameter untuk distribusi dokumen PDF melalui WhatsApp (§7.1).
 */
export interface BagikanDokumenPdfWhatsAppParams {
  filename: string;
  file?: File | Blob;
  data?: BlobPart[] | Blob | string;
  title?: string;
  text?: string;
  onNativeShareTriggered?: () => void;
}

/**
 * Hasil eksekusi distribusi WhatsApp (§7.1).
 */
export interface HasilDistribusiWhatsApp {
  success: boolean;
  method: "native_share";
  filename: string;
  shareData: ShareData;
}

/**
 * Mekanisme Pembagian Dokumen ke WhatsApp (§7.1):
 * - Memanfaatkan Web Share API (`navigator.share`) pada mobile & tablet.
 * - Melampirkan langsung dokumen PDF ke share sheet.
 * - Menyediakan file PDF melalui native sharing pada perangkat yang mendukung.
 * - Pemilihan aplikasi tujuan (WhatsApp) dan kontak dilakukan oleh mekanisme share OS/perangkat secara manual oleh Bidan.
 * - Mematuhi pola nama file canonical Posyandu_Sida_Mukti_RW_{rw}.pdf (§10).
 */
export async function bagikanDokumenPdfWhatsApp(
  params: BagikanDokumenPdfWhatsAppParams,
): Promise<HasilDistribusiWhatsApp> {
  // Verifikasi canonical filename alur distribusi (§10)
  assertCanonicalPdfFilenameFlow(params.filename, "distribution");

  // Siapkan objek File PDF untuk dilampirkan
  let pdfFile: File;
  if (typeof File !== "undefined" && params.file instanceof File) {
    if (params.file.name !== params.filename) {
      pdfFile = new File([params.file], params.filename, {
        type: "application/pdf",
      });
    } else {
      pdfFile = params.file;
    }
  } else if (typeof File !== "undefined" && params.file instanceof Blob) {
    pdfFile = new File([params.file], params.filename, {
      type: "application/pdf",
    });
  } else if (params.data && typeof File !== "undefined") {
    pdfFile = createPdfFile(params.data, params.filename);
  } else if (typeof File !== "undefined") {
    pdfFile = createPdfFile(["%PDF-1.4\n"], params.filename);
  } else {
    // Fallback object jika File class tidak ada di global scope (e.g. node mock)
    pdfFile = {
      name: params.filename,
      type: "application/pdf",
      size: 10,
    } as unknown as File;
  }

  const shareData: ShareData = {
    title: params.title || "Dokumen PDF Posyandu Sida Mukti",
    text: params.text || "Dokumen PDF Posyandu Sida Mukti",
    files: [pdfFile],
  };

  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function"
  ) {
    throw new Error(
      "Web Share API ('navigator.share') tidak didukung pada browser/lingkungan ini (§7.1).",
    );
  }

  // Notifikasi callback bahwa share sheet native dipicu
  params.onNativeShareTriggered?.();

  // Memicu native share sheet OS
  await navigator.share(shareData);

  return {
    success: true,
    method: "native_share",
    filename: params.filename,
    shareData,
  };
}

/**
 * Parameter untuk pengunduhan dokumen PDF lokal (§7.2).
 */
export interface UnduhDokumenPdfLokalParams {
  filename: string;
  data?: BlobPart[] | Blob | string | Uint8Array;
  file?: File | Blob;
}

/**
 * Hasil eksekusi pengunduhan dokumen PDF lokal (§7.2).
 */
export interface HasilUnduhDokumenPdfLokal {
  success: boolean;
  filename: string;
  blobSize: number;
}

/**
 * Mekanisme Pengunduhan Dokumen sebagai File PDF (§7.2):
 * - Mengunduh dokumen sebagai file PDF.
 * - File PDF yang diunduh tersedia secara lokal pada perangkat sehingga dapat digunakan oleh bidan.
 * - Mematuhi pola nama file canonical Posyandu_Sida_Mukti_RW_{rw}.pdf (§10).
 */
export function unduhDokumenPdfLokal(
  params: UnduhDokumenPdfLokalParams,
): HasilUnduhDokumenPdfLokal {
  // Verifikasi canonical filename alur download (§10)
  assertCanonicalPdfFilenameFlow(params.filename, "download");

  let blob: Blob;
  if (typeof Blob !== "undefined" && params.file instanceof Blob) {
    blob = params.file;
  } else if (typeof Blob !== "undefined" && params.data instanceof Blob) {
    blob = params.data;
  } else if (typeof Blob !== "undefined" && params.data instanceof Uint8Array) {
    blob = new Blob([params.data as unknown as BlobPart], { type: "application/pdf" });
  } else if (params.data && typeof Blob !== "undefined") {
    const parts = Array.isArray(params.data) ? params.data : [params.data];
    blob = new Blob(parts as unknown as BlobPart[], { type: "application/pdf" });
  } else if (typeof Blob !== "undefined") {
    blob = new Blob(["%PDF-1.4\n"], { type: "application/pdf" });
  } else {
    blob = { size: 10, type: "application/pdf" } as unknown as Blob;
  }

  // Jika di lingkungan browser (window/document tersedia)
  if (typeof window !== "undefined" && typeof document !== "undefined") {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.style.display = "none";
    anchor.href = url;
    anchor.download = params.filename;

    document.body.appendChild(anchor);
    anchor.click();

    setTimeout(() => {
      try {
        if (anchor.parentNode) {
          anchor.parentNode.removeChild(anchor);
        }
        if (typeof URL !== "undefined" && typeof URL.revokeObjectURL === "function") {
          URL.revokeObjectURL(url);
        }
      } catch {
        // Abaikan error cleanup di lingkungan pengujian/non-browser
      }
    }, 100);
  }

  return {
    success: true,
    filename: params.filename,
    blobSize: blob.size,
  };
}

// ─── §8 & §9 Mekanisme Fallback Web Share API & Penanganan Gagal ───────────

/**
 * §8.1 & §9.3 Pesan instruksi fallback pembagian file manual:
 * "Perangkat atau browser tidak mendukung fitur berbagi langsung. File PDF telah diunduh ke perangkat Anda. Silakan bagikan file tersebut secara manual melalui aplikasi yang tersedia, termasuk WhatsApp apabila tersedia."
 */
export const PESAN_FALLBACK_MANUAL_SHARE =
  "Perangkat atau browser tidak mendukung fitur berbagi langsung. File PDF telah diunduh ke perangkat Anda. Silakan bagikan file tersebut secara manual melalui aplikasi yang tersedia, termasuk WhatsApp apabila tersedia." as const;

/**
 * §9.2 Pesan feedback pembatalan oleh pengguna:
 * "Proses pembagian dibatalkan oleh pengguna."
 */
export const PESAN_PEMBATALAN_PENGGUNA =
  "Proses pembagian dibatalkan oleh pengguna." as const;

/**
 * §9.1 Pesan feedback error saat pembentukan file PDF gagal sebelum proses distribusi/unduh dimulai:
 * "Pembentukan file PDF gagal sebelum proses distribusi dimulai. Halaman tetap dapat digunakan, silakan coba beberapa saat lagi."
 */
export const PESAN_ERROR_PEMBENTUKAN_PDF =
  "Pembentukan file PDF gagal sebelum proses distribusi dimulai. Halaman tetap dapat digunakan, silakan coba beberapa saat lagi." as const;

/**
 * §9.3 Pesan feedback error saat proses unduh lokal gagal:
 * "Gagal mengunduh file PDF ke perangkat Anda. File belum berhasil disimpan."
 */
export const PESAN_ERROR_UNDUH_LOKAL_GAGAL =
  "Gagal mengunduh file PDF ke perangkat Anda. File belum berhasil disimpan." as const;

/**
 * Deteksi apakah sebuah error penolakan Web Share API merupakan pembatalan oleh pengguna (§9.2).
 * Sesuai W3C Web Share API spesifikasi:
 * - Pembatalan oleh pengguna melempar DOMException dengan nama 'AbortError'.
 * - Bukan indikasi bahwa WhatsApp tidak terpasang atau tidak dapat dibuka pada perangkat.
 */
export function isShareAbortError(error: unknown): boolean {
  if (!error) return false;
  if (typeof error === "object") {
    const err = error as Record<string, unknown>;
    if (err.name === "AbortError") return true;
    if (typeof err.message === "string") {
      const msg = err.message.toLowerCase();
      if (
        msg.includes("aborterror") ||
        msg.includes("share canceled") ||
        msg.includes("user abort") ||
        msg.includes("user cancelled") ||
        msg.includes("user canceled") ||
        msg.includes("the operation was aborted")
      ) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Deteksi apakah browser/perangkat menyediakan mekanisme native file sharing yang diperlukan (§9.2).
 */
export function canUseNativeFileShare(file?: File | Blob): boolean {
  if (typeof navigator === "undefined") return false;
  if (typeof navigator.share !== "function") return false;
  if (typeof navigator.canShare === "function") {
    try {
      const testFile =
        file instanceof File
          ? file
          : typeof File !== "undefined"
            ? new File([""], "test.pdf", { type: "application/pdf" })
            : undefined;
      if (testFile) {
        return navigator.canShare({ files: [testFile] });
      }
    } catch {
      return false;
    }
  }
  return true;
}

/**
 * Mengarahkan pengguna ke aplikasi WhatsApp saat proses fallback dijalankan (§8.1 & §9.3).
 * Menyertakan parameter teks pesan agar WhatsApp memproses intent berbagi secara valid dan tidak
 * memunculkan error 'Tidak bisa membuka tautan obrolan ini'.
 * Pada mobile/tablet, membuka deep link 'whatsapp://send?text=...' langsung ke aplikasi WhatsApp.
 * Pada desktop, membuka 'https://web.whatsapp.com' di jendela baru.
 */
export function bukaWhatsAppFallback(filename?: string): void {
  if (typeof window === "undefined") return;
  try {
    const isMobile = isMobileOrTabletDevice();
    setTimeout(() => {
      try {
        if (isMobile) {
          if (
            typeof window.location?.href === "string" ||
            typeof window.location?.assign === "function"
          ) {
            const namaDokumen = filename
              ? filename.replace(/\.pdf$/i, "").replace(/_/g, " ")
              : "Dokumen Posyandu Sida Mukti";
            const teksPesan = encodeURIComponent(
              `Berikut dokumen PDF: ${namaDokumen}. Berkas telah tersimpan di perangkat Anda.`
            );
            window.location.href = `whatsapp://send?text=${teksPesan}`;
          }
        } else if (typeof window.open === "function") {
          window.open("https://web.whatsapp.com", "_blank", "noopener,noreferrer");
        }
      } catch {
        // Abaikan jika ada restriksi lingkungan browser
      }
    }, 400);
  } catch {
    // Abaikan jika di lingkungan non-browser
  }
}

/**
 * Status hasil proses distribusi PDF dengan penanganan fallback (§8 & §9).
 */
export type StatusHasilDistribusiPdf =
  | "berhasil_native_share"
  | "pembatalan_pengguna"
  | "fallback_unduh_berhasil"
  | "fallback_unduh_gagal"
  | "error_pembentukan_pdf";

/**
 * Kontrak hasil distribusi PDF dengan fallback terstruktur (§8 & §9).
 */
export interface HasilDistribusiPdfWithFallback {
  status: StatusHasilDistribusiPdf;
  sukses: boolean;
  pesan: string;
  instruksiManual?: string;
  isUserCancellation: boolean;
  isFallbackExecuted: boolean;
  isFileSavedLocally: boolean;
  fileDipertahankan: boolean;
  filename: string;
  error?: unknown;
}

/**
 * Parameter untuk orkestrasi distribusi dokumen PDF WhatsApp dengan fallback (§8 & §9).
 */
export interface DistribusikanPdfWhatsAppWithFallbackParams {
  filename: string;
  generatePdf?: () => Promise<Blob | File | string | BlobPart[] | Uint8Array> | Blob | File | string | BlobPart[] | Uint8Array;
  file?: File | Blob;
  data?: BlobPart[] | Blob | string | Uint8Array;
  title?: string;
  text?: string;
  onStatusChange?: (status: HasilDistribusiPdfWithFallback) => void;
  customDownloader?: (params: UnduhDokumenPdfLokalParams) => HasilUnduhDokumenPdfLokal;
}

/**
 * Orkestrasi Distribusi Dokumen PDF via WhatsApp dengan Fallback Komprehensif (§8 & §9):
 *
 * 1. §9.1 Penanganan Kegagalan Pembentukan PDF:
 *    Jika pembentukan PDF gagal sebelum proses distribusi/unduh dimulai, sistem menghentikan proses,
 *    mempertahankan halaman tetap dapat digunakan, dan menampilkan feedback error kepada Bidan.
 *
 * 2. §8.1 Fallback Browser/Perangkat Tidak Mendukung Web Share API:
 *    Jika Web Share API tidak didukung, sistem otomatis mengunduh file PDF secara lokal dan
 *    memunculkan instruksi agar Bidan membagikan file tersebut secara manual melalui aplikasi yang tersedia.
 *
 * 3. §9.2 Deteksi Error navigator.share & Pembatalan Pengguna:
 *    Jika navigator.share ditolak karena pembatalan pengguna (AbortError), sistem memperlakukan kondisi ini
 *    sebagai pembatalan pengguna (BUKAN indikasi WhatsApp tidak terpasang). Fallback unduh otomatis TIDAK
 *    dijalankan, file hasil ekspor dipertahankan, dan feedback pembatalan pengguna ditampilkan.
 *
 * 4. §9.3 Fallback Kegagalan Native Share & Penanganan Unduh Lokal Gagal:
 *    Jika native share gagal (selain pembatalan), sistem otomatis mengunduh file secara lokal dan memunculkan
 *    instruksi manual. Apabila proses unduh lokal gagal, sistem menampilkan feedback error dan tidak boleh
 *    menyatakan bahwa file telah berhasil disimpan pada perangkat.
 *    Sistem tidak boleh menyimpulkan WhatsApp tidak terpasang hanya berdasarkan kegagalan/pembatalan navigator.share.
 *
 * 5. §10 Penegakan Canonical Filename:
 *    Pola canonical Posyandu_Sida_Mukti_RW_{rw}.pdf wajib digunakan secara konsisten pada alur distribusi dan unduhan fallback.
 */
export async function distribusikanDokumenPdfWhatsAppWithFallback(
  params: DistribusikanPdfWhatsAppWithFallbackParams,
): Promise<HasilDistribusiPdfWithFallback> {
  // Verifikasi canonical filename alur distribusi (§10)
  assertCanonicalPdfFilenameFlow(params.filename, "distribution");

  const downloader = params.customDownloader || unduhDokumenPdfLokal;

  // ─── 1. §9.1 Pembentukan File PDF Sebelum Distribusi Dimulai ──────────────
  let pdfContent: BlobPart[] | Blob | File | string | Uint8Array;
  try {
    if (params.generatePdf) {
      pdfContent = await params.generatePdf();
      if (!pdfContent) {
        throw new Error("Hasil pembentukan file PDF kosong.");
      }
    } else if (params.file) {
      pdfContent = params.file;
    } else if (params.data) {
      pdfContent = params.data;
    } else {
      // Default placeholder header PDF jika konten tidak dioper eksplisit
      pdfContent = "%PDF-1.4\n";
    }
  } catch (err) {
    // Apabila pembentukan file PDF gagal sebelum proses Web Share API atau unduh dimulai (§9.1):
    // - Sistem wajib menghentikan proses distribusi/unduh
    // - Mempertahankan halaman tetap dapat digunakan
    // - Menampilkan feedback error kepada Bidan
    const failureResult: HasilDistribusiPdfWithFallback = {
      status: "error_pembentukan_pdf",
      sukses: false,
      pesan: PESAN_ERROR_PEMBENTUKAN_PDF,
      isUserCancellation: false,
      isFallbackExecuted: false,
      isFileSavedLocally: false,
      fileDipertahankan: false,
      filename: params.filename,
      error: err,
    };
    params.onStatusChange?.(failureResult);
    return failureResult;
  }

  // Siapkan File / Blob untuk native share dan download fallback
  let pdfFile: File;
  let pdfBlob: Blob;
  if (typeof File !== "undefined" && pdfContent instanceof File) {
    pdfFile =
      pdfContent.name === params.filename
        ? pdfContent
        : new File([pdfContent], params.filename, { type: "application/pdf" });
    pdfBlob = pdfFile;
  } else if (typeof Blob !== "undefined" && pdfContent instanceof Blob) {
    pdfBlob = pdfContent;
    pdfFile =
      typeof File !== "undefined"
        ? new File([pdfBlob], params.filename, { type: "application/pdf" })
        : ({ name: params.filename, type: "application/pdf", size: pdfBlob.size } as unknown as File);
  } else {
    const parts = (Array.isArray(pdfContent) ? pdfContent : [pdfContent]) as unknown as BlobPart[];
    pdfBlob =
      typeof Blob !== "undefined"
        ? new Blob(parts, { type: "application/pdf" })
        : ({ size: 10, type: "application/pdf" } as unknown as Blob);
    pdfFile =
      typeof File !== "undefined"
        ? new File(parts, params.filename, { type: "application/pdf" })
        : ({ name: params.filename, type: "application/pdf", size: 10 } as unknown as File);
  }

  // ─── 2. §8.1 & §9.2 Deteksi Apakah Native Share Tersedia ───────────────────
  const isWebShareAvailable = canUseWebShareApi() && canUseNativeFileShare(pdfFile);

  if (!isWebShareAvailable) {
    // Browser atau perangkat tidak mendukung Web Share API (§8.1 & §9.2):
    // 1. Sistem harus otomatis mengunduh file PDF secara lokal (§8.1 & §9.3).
    // 2. Jika unduh lokal gagal:
    //    - Sistem wajib menampilkan feedback error kepada Bidan
    //    - Tidak boleh menyatakan bahwa file telah berhasil disimpan pada perangkat (§9.3).
    // 3. Jika unduh lokal berhasil:
    //    - Memunculkan instruksi agar Bidan membagikan file yang telah terunduh secara manual (§8.1 & §9.3).
    try {
      downloader({
        filename: params.filename,
        file: pdfBlob,
      });

      // Meneruskan dan mengarahkan pengguna ke aplikasi WhatsApp saat fallback dijalankan (§8.1 & §9.3)
      bukaWhatsAppFallback(params.filename);

      const fallbackSuccess: HasilDistribusiPdfWithFallback = {
        status: "fallback_unduh_berhasil",
        sukses: true,
        pesan: PESAN_FALLBACK_MANUAL_SHARE,
        instruksiManual: PESAN_FALLBACK_MANUAL_SHARE,
        isUserCancellation: false,
        isFallbackExecuted: true,
        isFileSavedLocally: true,
        fileDipertahankan: true,
        filename: params.filename,
      };
      params.onStatusChange?.(fallbackSuccess);
      return fallbackSuccess;
    } catch (downloadErr) {
      const fallbackDownloadFail: HasilDistribusiPdfWithFallback = {
        status: "fallback_unduh_gagal",
        sukses: false,
        pesan: PESAN_ERROR_UNDUH_LOKAL_GAGAL,
        isUserCancellation: false,
        isFallbackExecuted: true,
        isFileSavedLocally: false, // Wajib TIDAK menyatakan bahwa file telah berhasil disimpan (§9.3)
        fileDipertahankan: true,
        filename: params.filename,
        error: downloadErr,
      };
      params.onStatusChange?.(fallbackDownloadFail);
      return fallbackDownloadFail;
    }
  }

  // ─── 3. Eksekusi Web Share API (navigator.share) ──────────────────────────
  try {
    await bagikanDokumenPdfWhatsApp({
      filename: params.filename,
      file: pdfFile,
      title: params.title,
      text: params.text,
    });

    const shareSuccess: HasilDistribusiPdfWithFallback = {
      status: "berhasil_native_share",
      sukses: true,
      pesan: "Dokumen PDF berhasil dibagikan melalui native share sheet.",
      isUserCancellation: false,
      isFallbackExecuted: false,
      isFileSavedLocally: false,
      fileDipertahankan: true,
      filename: params.filename,
    };
    params.onStatusChange?.(shareSuccess);
    return shareSuccess;
  } catch (shareErr) {
    // ─── 4. §9.2 Evaluasi Apakah Penolakan adalah Pembatalan Pengguna ─────────
    if (isShareAbortError(shareErr)) {
      // Apabila penolakan Web Share API terjadi karena pembatalan oleh pengguna (§9.2):
      // - Sistem wajib memperlakukan kondisi tersebut sebagai pembatalan pengguna
      // - BUKAN sebagai indikasi bahwa WhatsApp tidak terpasang atau tidak dapat dibuka pada perangkat (§9.2 & §9.3)
      // - Mekanisme fallback pada §9.3 TIDAK dijalankan secara otomatis (§9.2)
      // - Sistem mempertahankan file hasil ekspor (§9.2)
      // - Menampilkan feedback bahwa proses pembagian dibatalkan oleh pengguna (§9.2)
      const userCancellationResult: HasilDistribusiPdfWithFallback = {
        status: "pembatalan_pengguna",
        sukses: false,
        pesan: PESAN_PEMBATALAN_PENGGUNA,
        isUserCancellation: true,
        isFallbackExecuted: false, // Fallback TIDAK dijalankan secara otomatis
        isFileSavedLocally: false,
        fileDipertahankan: true, // Sistem mempertahankan file hasil ekspor
        filename: params.filename,
        error: shareErr,
      };
      params.onStatusChange?.(userCancellationResult);
      return userCancellationResult;
    }

    // ─── 5. §9.3 Eksekusi Fallback Saat Share Gagal Selain Pembatalan ─────────
    // Sistem tidak boleh menyimpulkan bahwa WhatsApp tidak terpasang hanya berdasarkan kegagalan navigator.share (§9.3).
    // Jalankan fallback: unduh file PDF secara lokal dan munculkan instruksi manual.
    try {
      downloader({
        filename: params.filename,
        file: pdfBlob,
      });

      // Meneruskan dan mengarahkan pengguna ke aplikasi WhatsApp saat fallback dijalankan (§8.1 & §9.3)
      bukaWhatsAppFallback(params.filename);

      const fallbackShareFailResult: HasilDistribusiPdfWithFallback = {
        status: "fallback_unduh_berhasil",
        sukses: true,
        pesan: PESAN_FALLBACK_MANUAL_SHARE,
        instruksiManual: PESAN_FALLBACK_MANUAL_SHARE,
        isUserCancellation: false,
        isFallbackExecuted: true,
        isFileSavedLocally: true,
        fileDipertahankan: true,
        filename: params.filename,
        error: shareErr,
      };
      params.onStatusChange?.(fallbackShareFailResult);
      return fallbackShareFailResult;
    } catch (downloadErr) {
      const fallbackShareAndDownloadFail: HasilDistribusiPdfWithFallback = {
        status: "fallback_unduh_gagal",
        sukses: false,
        pesan: PESAN_ERROR_UNDUH_LOKAL_GAGAL,
        isUserCancellation: false,
        isFallbackExecuted: true,
        isFileSavedLocally: false, // Wajib TIDAK menyatakan file telah tersimpan (§9.3)
        fileDipertahankan: true,
        filename: params.filename,
        error: downloadErr,
      };
      params.onStatusChange?.(fallbackShareAndDownloadFail);
      return fallbackShareAndDownloadFail;
    }
  }
}



