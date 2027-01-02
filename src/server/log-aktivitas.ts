import "server-only";

import prisma from "@/lib/prisma";
import { kategori_aktivitas, jenis_ikon_status, type Prisma } from "@prisma/client";

/**
 * LogAktivitasItem — Representasi serializable aman untuk Client Component.
 * Nilai BigInt id dikonversi menjadi string agar tidak memicu error JSON serialization.
 */
export interface LogAktivitasItem {
  id: string;
  kategori_aktivitas: "Autentikasi" | "Data Warga" | "Sistem";
  kategori_enum: kategori_aktivitas;
  jenis_ikon_status: "Success" | "Info" | "Warning" | "Danger";
  jenis_ikon_enum: jenis_ikon_status;
  nama_aktor_snapshot: string;
  jabatan_aktor_snapshot: string;
  deskripsi_aktivitas: string;
  waktu_aktivitas: string; // ISO string
}

export type KategoriFilterOption = "Semua" | "Autentikasi" | "Data Warga" | "Sistem";

export interface GetLogAktivitasFilter {
  search?: string;
  kategori?: KategoriFilterOption;
  cursor?: string; // id log terakhir untuk cursor-based infinite scroll
  limit?: number;
}

export interface PaginatedLogResult {
  items: LogAktivitasItem[];
  nextCursor: string | null;
  hasMore: boolean;
  totalCount: number;
}

/**
 * Mapping string label canonical ke enum Prisma
 */
export const KATEGORI_LABEL_TO_ENUM: Record<
  "Autentikasi" | "Data Warga" | "Sistem",
  kategori_aktivitas
> = {
  Autentikasi: kategori_aktivitas.AUTENTIKASI,
  "Data Warga": kategori_aktivitas.DATA_WARGA,
  Sistem: kategori_aktivitas.SISTEM,
};

export const KATEGORI_ENUM_TO_LABEL: Record<
  kategori_aktivitas,
  "Autentikasi" | "Data Warga" | "Sistem"
> = {
  [kategori_aktivitas.AUTENTIKASI]: "Autentikasi",
  [kategori_aktivitas.DATA_WARGA]: "Data Warga",
  [kategori_aktivitas.SISTEM]: "Sistem",
};

export const STATUS_IKON_ENUM_TO_LABEL: Record<
  jenis_ikon_status,
  "Success" | "Info" | "Warning" | "Danger"
> = {
  [jenis_ikon_status.SUCCESS]: "Success",
  [jenis_ikon_status.INFO]: "Info",
  [jenis_ikon_status.WARNING]: "Warning",
  [jenis_ikon_status.DANGER]: "Danger",
};

export const STATUS_IKON_LABEL_TO_ENUM: Record<
  "Success" | "Info" | "Warning" | "Danger",
  jenis_ikon_status
> = {
  Success: jenis_ikon_status.SUCCESS,
  Info: jenis_ikon_status.INFO,
  Warning: jenis_ikon_status.WARNING,
  Danger: jenis_ikon_status.DANGER,
};

/**
 * Helper untuk format item log ke bentuk serializable aman
 */
function serializeLogItem(raw: {
  id: bigint;
  kategori_aktivitas: kategori_aktivitas;
  jenis_ikon_status: jenis_ikon_status;
  nama_aktor_snapshot: string;
  jabatan_aktor_snapshot: string;
  deskripsi_aktivitas: string;
  waktu_aktivitas: Date;
}): LogAktivitasItem {
  return {
    id: raw.id.toString(),
    kategori_aktivitas: KATEGORI_ENUM_TO_LABEL[raw.kategori_aktivitas] || "Sistem",
    kategori_enum: raw.kategori_aktivitas,
    jenis_ikon_status: STATUS_IKON_ENUM_TO_LABEL[raw.jenis_ikon_status] || "Info",
    jenis_ikon_enum: raw.jenis_ikon_status,
    nama_aktor_snapshot: raw.nama_aktor_snapshot,
    jabatan_aktor_snapshot: raw.jabatan_aktor_snapshot,
    deskripsi_aktivitas: raw.deskripsi_aktivitas,
    waktu_aktivitas: raw.waktu_aktivitas.toISOString(),
  };
}

/**
 * getLogAktivitasPaginated — Query database log aktivitas untuk Infinite Scroll
 * Mendukung partial search pada Nama Aktor & Kata Kunci Aktivitas (§6.8),
 * filter kategori choice chips (§6.9), dan pengurutan kronologis DESC (§6.2, §13.7).
 */
export async function getLogAktivitasPaginated(
  filter: GetLogAktivitasFilter = {}
): Promise<PaginatedLogResult> {
  const { search, kategori = "Semua", cursor } = filter;
  const limit = Math.max(1, Math.min(Math.floor(Number(filter.limit ?? 15) || 15), 100));

  // 1. Bangun kondisi filter WHERE
  const where: Prisma.log_aktivitasWhereInput = {};

  // Filter Kategori (hanya bila bukan "Semua")
  if (kategori && kategori !== "Semua" && KATEGORI_LABEL_TO_ENUM[kategori as "Autentikasi" | "Data Warga" | "Sistem"]) {
    where.kategori_aktivitas = KATEGORI_LABEL_TO_ENUM[kategori as "Autentikasi" | "Data Warga" | "Sistem"];
  }

  // Filter Partial Search pada Nama Aktor Snapshot dan Deskripsi Aktivitas (§6.8)
  if (search && search.trim().length > 0) {
    const query = search.trim().slice(0, 100);
    where.OR = [
      {
        nama_aktor_snapshot: {
          contains: query,
          mode: "insensitive",
        },
      },
      {
        deskripsi_aktivitas: {
          contains: query,
          mode: "insensitive",
        },
      },
    ];
  }

  // Validasi cursor numerik sebelum BigInt(cursor)
  let parsedCursor: bigint | null = null;
  if (cursor !== undefined && cursor !== null && String(cursor).trim() !== "") {
    const cursorStr = String(cursor).trim();
    if (!/^\d+$/.test(cursorStr)) {
      throw new Error("Cursor log aktivitas tidak valid.");
    }
    parsedCursor = BigInt(cursorStr);
  }

  // 2. Hitung total data yang cocok untuk statistik
  const totalCount = await prisma.log_aktivitas.count({ where });

  // 3. Query records dengan cursor pagination + tie-breaker id DESC
  const take = limit + 1; // ambil 1 item ekstra untuk mengecek hasMore
  const queryArgs: Prisma.log_aktivitasFindManyArgs = {
    where,
    orderBy: [
      { waktu_aktivitas: "desc" },
      { id: "desc" },
    ],
    take,
  };

  if (parsedCursor !== null) {
    queryArgs.cursor = {
      id: parsedCursor,
    };
    queryArgs.skip = 1; // lewati cursor item itu sendiri
  }

  const rawItems = await prisma.log_aktivitas.findMany(queryArgs);

  const hasMore = rawItems.length > limit;
  const slicedItems = hasMore ? rawItems.slice(0, limit) : rawItems;

  const lastItem = slicedItems[slicedItems.length - 1];
  const nextCursor =
    hasMore && lastItem
      ? lastItem.id.toString()
      : null;

  return {
    items: slicedItems.map(serializeLogItem),
    nextCursor,
    hasMore,
    totalCount,
  };
}

export interface RecordLogAktivitasInput {
  kategori_aktivitas: kategori_aktivitas | "Autentikasi" | "Data Warga" | "Sistem";
  jenis_ikon_status: jenis_ikon_status | "Success" | "Info" | "Warning" | "Danger";
  nama_aktor_snapshot: string;
  jabatan_aktor_snapshot: string;
  deskripsi_aktivitas: string;
  waktu_aktivitas?: Date;
}

/**
 * recordLogAktivitas — Canonical helper untuk mencatat log aktivitas
 * Sesuai Dokumen Spesifik §6.1, §6.3, §6.4, §6.5 dan _Global/02.md §13.
 *
 * Catatan: Aksi submit/save pada form skrining yang dikecualikan sistem
 * secara eksplisit TIDAK boleh memanggil fungsi ini (§6.1).
 */
export async function recordLogAktivitas(
  input: RecordLogAktivitasInput
): Promise<LogAktivitasItem | null> {
  try {
    const kategoriEnum: kategori_aktivitas =
      typeof input.kategori_aktivitas === "string" &&
      KATEGORI_LABEL_TO_ENUM[input.kategori_aktivitas as keyof typeof KATEGORI_LABEL_TO_ENUM]
        ? KATEGORI_LABEL_TO_ENUM[input.kategori_aktivitas as keyof typeof KATEGORI_LABEL_TO_ENUM]
        : (input.kategori_aktivitas as kategori_aktivitas);

    const statusIkonEnum: jenis_ikon_status =
      typeof input.jenis_ikon_status === "string" &&
      STATUS_IKON_LABEL_TO_ENUM[input.jenis_ikon_status as keyof typeof STATUS_IKON_LABEL_TO_ENUM]
        ? STATUS_IKON_LABEL_TO_ENUM[input.jenis_ikon_status as keyof typeof STATUS_IKON_LABEL_TO_ENUM]
        : (input.jenis_ikon_status as jenis_ikon_status);

    const created = await prisma.log_aktivitas.create({
      data: {
        kategori_aktivitas: kategoriEnum,
        jenis_ikon_status: statusIkonEnum,
        nama_aktor_snapshot: input.nama_aktor_snapshot.trim(),
        jabatan_aktor_snapshot: input.jabatan_aktor_snapshot.trim(),
        deskripsi_aktivitas: input.deskripsi_aktivitas.trim(),
        waktu_aktivitas: input.waktu_aktivitas || new Date(),
      },
    });

    return serializeLogItem(created);
  } catch (error) {
    // Audit logging failure should not crash main transaction if isolated,
    // but report error clearly.
    console.error("[AUDIT LOG ERROR] Gagal mencatat log aktivitas:", error);
    return null;
  }
}

/**
 * cleanupLogAktivitas — Pembersihan otomatis retensi 2 tahun
 * Sesuai Dokumen Spesifik §6.11 dan _Global/02.md §13.7, §16.5.
 */
export async function cleanupLogAktivitas(): Promise<{
  dihapus: number;
  waktuEksekusi: Date;
}> {
  const waktuEksekusi = new Date();
  const batasRetensi = new Date();
  batasRetensi.setFullYear(batasRetensi.getFullYear() - 2);

  const hasil = await prisma.log_aktivitas.deleteMany({
    where: {
      waktu_aktivitas: {
        lt: batasRetensi,
      },
    },
  });

  return {
    dihapus: hasil.count,
    waktuEksekusi,
  };
}
