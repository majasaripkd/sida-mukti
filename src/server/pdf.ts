/**
 * Backend Service & Database Resolver untuk Ekspor Dokumen PDF Posyandu
 * Dokumen Sumber: _Global/06.md
 *
 * Scope Fase 1:
 *   §1     — Tujuan dan Cakupan Fitur
 *   §2.1   — Standar Dokumen PDF: Ukuran Kertas dan Margin
 *   §10    — Constraint dan Dependency Implementasi (Canonical Filename & Database RW)
 *   §10.1  — Komponen yang Wajib Dipertahankan
 *   §10.2  — Dependency Distribusi
 */

import "server-only";

import prisma from "@/lib/prisma";
import {
  formatCanonicalPdfFilename,
  resolveRwFromJadwalPosyandu,
  type NilaiRwValid,
} from "@/lib/pdf";

export * from "@/lib/pdf";

/**
 * Mengambil record jadwal_posyandu berdasarkan ID dan mengembalikan RW valid (§10 & §10.2).
 */
export async function getJadwalPosyanduRwById(
  jadwalId: number,
): Promise<NilaiRwValid> {
  const jadwal = await prisma.jadwal_posyandu.findUnique({
    where: { id: jadwalId },
    select: {
      id: true,
      rw: true,
      hari: true,
      tanggal: true,
    },
  });

  if (!jadwal) {
    throw new Error(
      `Data jadwal_posyandu dengan ID ${jadwalId} tidak ditemukan di database.`,
    );
  }

  return resolveRwFromJadwalPosyandu(jadwal.rw);
}

/**
 * Menghasilkan canonical filename PDF langsung dari ID jadwal_posyandu (§10 & §10.2):
 * Pola canonical: Posyandu_Sida_Mukti_RW_{rw}.pdf
 * dengan {rw} diambil dari nilai `jadwal_posyandu.rw` yang valid (kode 2 digit dinamis 01–99).
 */
export async function resolveCanonicalPdfFilenameForJadwalId(
  jadwalId: number,
): Promise<string> {
  const validRw = await getJadwalPosyanduRwById(jadwalId);
  return formatCanonicalPdfFilename(validRw);
}

// ─── §5.2 Database Resolver untuk nama_bidan Dinamis ────────────────────────

/**
 * Mengambil nama bidan aktif dari database canonical `bidan` (§5.2).
 * nama_bidan harus bersifat dinamis dan mengikuti data bidan yang tersedia pada sistem.
 */
export async function getNamaBidanAktif(): Promise<string> {
  const bidanRecord = await prisma.bidan.findFirst({
    select: {
      nama_bidan: true,
    },
    orderBy: {
      id: "asc",
    },
  });

  if (!bidanRecord || !bidanRecord.nama_bidan) {
    throw new Error(
      "Data bidan tidak ditemukan pada sistem (§5.2). Pastikan data canonical bidan telah terdaftar.",
    );
  }

  return bidanRecord.nama_bidan;
}

// ─── §3, §4, §5 Document Builder & Renderer ─────────────────────────────────

/**
 * Helper format waktu jam:menit dari objek Date / string Time.
 */
function formatJamMenit(timeInput: Date | string): string {
  if (timeInput instanceof Date) {
    const hours = String(timeInput.getUTCHours()).padStart(2, "0");
    const minutes = String(timeInput.getUTCMinutes()).padStart(2, "0");
    return `${hours}:${minutes}`;
  }
  if (typeof timeInput === "string") {
    const match = timeInput.match(/(\d{2}):(\d{2})/);
    if (match) return `${match[1]}:${match[2]}`;
  }
  return String(timeInput);
}

/**
 * Membentuk objek DokumenPdfPosyandu terstruktur untuk data Jadwal Posyandu (§3, §4, §5):
 * - Judul dokumen: "Jadwal Posyandu" (contoh judul resmi §3.5)
 * - Isi utama: Tabel jadwal posyandu (border tunggal 1px warna gelap, header tebal) (§4.2)
 * - Informasi ekspor: Majasari, [Tanggal], nama_bidan dinamis (§5.1 & §5.2)
 */
export async function buildDokumenPdfJadwalPosyandu(
  jadwalId: number,
  options?: {
    ukuran_kertas?: import("@/lib/pdf").UkuranKertasPdf;
    waktu_ekspor?: Date | string;
  },
): Promise<import("@/lib/pdf").DokumenPdfPosyandu> {
  const jadwal = await prisma.jadwal_posyandu.findUnique({
    where: { id: jadwalId },
  });

  if (!jadwal) {
    throw new Error(
      `Data jadwal_posyandu dengan ID ${jadwalId} tidak ditemukan di database.`,
    );
  }

  const namaBidan = await getNamaBidanAktif();
  const waktuEkspor = options?.waktu_ekspor || new Date();
  const ukuranKertas = options?.ukuran_kertas || "A4";

  const { formatTanggalEkspor } = await import("@/lib/pdf");

  const tanggalStr = formatTanggalEkspor(jadwal.tanggal);
  const jamBukaStr = formatJamMenit(jadwal.jam_buka);
  const jamTutupStr = formatJamMenit(jadwal.jam_tutup);

  const doc: import("@/lib/pdf").DokumenPdfPosyandu = {
    ukuran_kertas: ukuranKertas,
    judul_dokumen: "Jadwal Posyandu", // §3.5 Contoh judul resmi
    layout: "jadwal_posyandu",
    isi_utama: {
      tipe: "tabel", // §4.1 & §4.2
      headers: ["Hari", "Tanggal", "Jam Operasional", "Wilayah RW"],
      rows: [
        [
          jadwal.hari,
          tanggalStr,
          `${jamBukaStr} - ${jamTutupStr} WIB`,
          `RW ${jadwal.rw}`,
        ],
      ],
      alignCols: ["center", "center", "center", "center"],
    },
    nama_bidan: namaBidan, // §5.2 Dinamis mengikuti data bidan di sistem
    waktu_ekspor: waktuEkspor,
  };

  const { validateDokumenPdf } = await import("@/lib/pdf");
  return validateDokumenPdf(doc);
}

/**
 * Membentuk objek DokumenPdfPosyandu terstruktur untuk daftar Jadwal Posyandu aktif (§3, §4, §5):
 * - Judul dokumen: "Jadwal Posyandu" (§3.5)
 * - Isi utama: Tabel jadwal posyandu (border tunggal 1px warna gelap, header tebal) (§4.2)
 *   Kolom: No, Hari, Tanggal, Jam Operasional, Wilayah RW
 *   Auto-sort canonical: tanggal ASC -> jam_buka ASC -> created_at ASC (§3.7)
 * - Informasi ekspor: Majasari, [Tanggal], nama_bidan dinamis (§5.1 & §5.2)
 * - Canonical filename: Posyandu_Sida_Mukti_RW_{rw}.pdf (§10)
 */
export async function buildDokumenPdfDaftarJadwalPosyandu(options?: {
  jadwalList?: Array<{
    id?: number;
    hari: string;
    tanggal?: Date | string;
    tanggalRaw?: string;
    tanggalFormatted?: string;
    jam_buka?: Date | string;
    jam_tutup?: Date | string;
    jamBuka?: string;
    jamTutup?: string;
    jamOperasional?: string;
    rw: string;
    createdAt?: string;
    created_at?: Date | string;
  }>;
  ukuran_kertas?: import("@/lib/pdf").UkuranKertasPdf;
  waktu_ekspor?: Date | string;
  nama_bidan?: string;
  filename?: string;
}): Promise<{
  doc: import("@/lib/pdf").DokumenPdfPosyandu;
  filename: string;
  totalItems: number;
}> {
  const namaBidan = options?.nama_bidan || (await getNamaBidanAktif());
  const waktuEkspor = options?.waktu_ekspor || new Date();
  const ukuranKertas = options?.ukuran_kertas || "A4";

  let items = options?.jadwalList;
  if (!items) {
    const { getJadwalPosyanduList } = await import("@/server/jadwal");
    items = await getJadwalPosyanduList();
  }

  if (items.length === 0) {
    throw new Error("Tidak terdapat jadwal aktif di dalam sistem (§3.10.1).");
  }

  const { formatTanggalEkspor, validateDokumenPdf } =
    await import("@/lib/pdf");

  const rows = items.map((item, idx) => {
    let tanggalStr = item.tanggalFormatted;
    if (!tanggalStr && item.tanggal) {
      tanggalStr = formatTanggalEkspor(item.tanggal);
    } else if (!tanggalStr && item.tanggalRaw) {
      tanggalStr = formatTanggalEkspor(new Date(`${item.tanggalRaw}T00:00:00.000Z`));
    }

    let jamOperasional = item.jamOperasional;
    if (!jamOperasional) {
      const jBuka = item.jamBuka || (item.jam_buka ? formatJamMenit(item.jam_buka) : "08:00");
      const jTutup = item.jamTutup || (item.jam_tutup ? formatJamMenit(item.jam_tutup) : "11:00");
      jamOperasional = `${jBuka} - ${jTutup} WIB`;
    }

    const rwStr = item.rw.startsWith("RW") ? item.rw : `RW ${item.rw}`;

    return [
      idx + 1,
      item.hari,
      tanggalStr || "-",
      jamOperasional,
      rwStr,
    ];
  });

  const filename = options?.filename || "Jadwal_Posyandu.pdf";

  const doc: import("@/lib/pdf").DokumenPdfPosyandu = {
    ukuran_kertas: ukuranKertas,
    judul_dokumen: "Jadwal Posyandu", // §3.5 Contoh judul resmi
    layout: "jadwal_posyandu",
    isi_utama: {
      tipe: "tabel", // §4.1 & §4.2
      headers: ["No", "Hari", "Tanggal", "Jam Operasional", "Wilayah RW"],
      rows,
      alignCols: ["center", "center", "center", "center", "center"],
    },
    nama_bidan: namaBidan, // §5.2 Dinamis mengikuti data bidan di sistem
    waktu_ekspor: waktuEkspor,
  };

  return {
    doc: validateDokumenPdf(doc),
    filename,
    totalItems: items.length,
  };
}

/**
 * Membentuk objek DokumenPdfPosyandu kustom dengan resolusi otomatis nama_bidan dari database jika belum disediakan (§5.2).
 */
export async function buildDokumenPdfCustom(params: {
  judul_dokumen: string;
  isi_utama: import("@/lib/pdf").IsiUtamaPdf;
  ukuran_kertas?: import("@/lib/pdf").UkuranKertasPdf;
  waktu_ekspor?: Date | string;
  nama_bidan?: string;
}): Promise<import("@/lib/pdf").DokumenPdfPosyandu> {
  const namaBidan = params.nama_bidan || (await getNamaBidanAktif());
  const { validateDokumenPdf } = await import("@/lib/pdf");

  const doc: import("@/lib/pdf").DokumenPdfPosyandu = {
    ukuran_kertas: params.ukuran_kertas || "A4",
    judul_dokumen: params.judul_dokumen,
    isi_utama: params.isi_utama,
    nama_bidan: namaBidan,
    waktu_ekspor: params.waktu_ekspor || new Date(),
  };

  return validateDokumenPdf(doc);
}

/**
 * Melakukan render HTML string layout PDF posyandu dari objek dokumen valid (§3, §4, §5).
 */
export async function renderDokumenPdfHtml(
  doc: import("@/lib/pdf").DokumenPdfPosyandu,
): Promise<string> {
  const { generateHtmlDokumenPdf } = await import("@/lib/pdf");
  return generateHtmlDokumenPdf(doc);
}

/**
 * Membentuk objek DokumenPdfPosyandu untuk jadwal penugasan kader posyandu (_Spesifik/Bidan_User.md §3.11, _Global/06.md §3.5, §10).
 */
export async function buildDokumenPdfPenugasanKader(options?: {
  formasi?: import("@/server/penugasan").PenugasanKaderItem[];
  ukuran_kertas?: import("@/lib/pdf").UkuranKertasPdf;
  waktu_ekspor?: Date | string;
  nama_bidan?: string;
  jadwalRw?: string;
  useCanonicalFilename?: boolean;
}): Promise<{
  doc: import("@/lib/pdf").DokumenPdfPosyandu;
  filename: string;
  canonicalFilename: string;
  totalItems: number;
}> {
  const { getFormasiAktif, getFormasiAcuanTerakhir } = await import("@/server/penugasan");
  const activeFormasi = await getFormasiAktif();
  const formasi =
    options?.formasi ||
    (activeFormasi.length > 0 ? activeFormasi : await getFormasiAcuanTerakhir());
  const namaBidan = options?.nama_bidan || (await getNamaBidanAktif());
  const waktuEkspor = options?.waktu_ekspor || new Date();
  const ukuranKertas = options?.ukuran_kertas || "A4";

  const rows = formasi.map((item, idx) => [
    idx + 1,
    item.tugas,
    item.kader?.nama_kader || item.nama_kader_snapshot || "-",
  ]);

  const {
    validateDokumenPdf,
    resolveRwFromJadwalPosyandu,
    formatCanonicalPdfFilename,
  } = await import("@/lib/pdf");

  let rwVal: import("@/lib/pdf").NilaiRwValid = "01";
  try {
    if (options?.jadwalRw) {
      rwVal = resolveRwFromJadwalPosyandu(options.jadwalRw);
    } else {
      const nearestJadwal = await prisma.jadwal_posyandu.findFirst({
        orderBy: [{ tanggal: "asc" }, { jam_buka: "asc" }, { created_at: "asc" }],
        select: { rw: true },
      });
      if (nearestJadwal?.rw) {
        rwVal = resolveRwFromJadwalPosyandu(nearestJadwal.rw);
      }
    }
  } catch {
    rwVal = "01";
  }

  const canonicalFilename = formatCanonicalPdfFilename(rwVal);
  const useCanonical = options?.useCanonicalFilename === true || options?.jadwalRw !== undefined;
  const judul = useCanonical ? "Daftar Pembagian Tugas Kader" : "Jadwal Penugasan Kader Posyandu";
  const filename = useCanonical ? canonicalFilename : "Jadwal_Penugasan_Kader_Posyandu.pdf";

  const doc: import("@/lib/pdf").DokumenPdfPosyandu = {
    ukuran_kertas: ukuranKertas,
    judul_dokumen: judul,
    layout: "tugas_kader",
    isi_utama: {
      tipe: "tabel",
      headers: ["No", "Tugas / Meja Pelayanan", "Nama Kader"],
      rows,
      alignCols: ["center", "center", "center"],
    },
    nama_bidan: namaBidan,
    waktu_ekspor: waktuEkspor,
  };

  return {
    doc: validateDokumenPdf(doc),
    filename,
    canonicalFilename,
    totalItems: formasi.length,
  };
}


