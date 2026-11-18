/**
 * Business Logic Layer — kader
 * server-only: import ini tidak boleh digunakan pada client components.
 */

import "server-only";

import path from "node:path";
import prisma from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { hitungUsia, getRefDate } from "@/lib/usia";
import {
  createKaderSchema,
  updateKaderSchema,
  updateStatusKeaktifanKaderSchema,
  MAX_FOTO_KADER_SIZE,
  ALLOWED_FOTO_KADER_EXTENSIONS,
  ERROR_FOTO_KADER_SIZE,
  ERROR_FOTO_KADER_FORMAT,
  type CreateKaderInput,
  type UpdateKaderInput,
  type UpdateStatusKeaktifanKaderInput,
} from "@/lib/validations/kader";
import {
  status_keaktifan_kader,
} from "@prisma/client";
import { deleteUploadedFile } from "@/server/upload-cleanup";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface KaderWithDerived {
  id: number;
  nik: string | null;
  nama_kader: string;
  tanggal_lahir: Date;
  rt_rw: string;
  no_hp: string | null;
  jabatan: string;
  foto_profil: string | null;
  status_keaktifan_kader: "Aktif" | "Nonaktif";
  created_at: Date;
  updated_at: Date | null;
  // Derived attribute (tidak ada di database)
  usia: number;
}

export interface ListKaderFilter {
  rt_rw?: string;
  status_keaktifan_kader?: string;
  nama_kader?: string;
  query?: string;
  limit?: number;
  offset?: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toPrismaStatus(status?: string): status_keaktifan_kader {
  if (status === "Nonaktif" || status === "NONAKTIF") {
    return status_keaktifan_kader.NONAKTIF;
  }
  return status_keaktifan_kader.AKTIF;
}

function withDerivedKader(
  row: Awaited<ReturnType<typeof prisma.kader.findUniqueOrThrow>>,
): KaderWithDerived {
  const refDate = getRefDate();
  const usia = hitungUsia(row.tanggal_lahir, refDate);
  const statusNormalized =
    row.status_keaktifan_kader === "NONAKTIF" ||
    (row.status_keaktifan_kader as string) === "Nonaktif"
      ? ("Nonaktif" as const)
      : ("Aktif" as const);

  return {
    ...row,
    status_keaktifan_kader: statusNormalized,
    usia,
  };
}

// ─── NIK Uniqueness Check ─────────────────────────────────────────────────────

export async function checkNikKaderUniqueness(
  nik?: string | null,
  excludeKaderId?: number,
): Promise<{ isUnique: boolean; message?: string }> {
  if (!nik || !nik.trim()) {
    return { isUnique: true };
  }
  const trimmed = nik.trim();
  if (trimmed.length !== 16 || !/^\d{16}$/.test(trimmed)) {
    return {
      isUnique: false,
      message: "NIK kader harus berjumlah tepat 16 digit angka.",
    };
  }

  const existing = await prisma.kader.findFirst({
    where: {
      nik: trimmed,
      ...(excludeKaderId !== undefined ? { id: { not: excludeKaderId } } : {}),
    },
    select: { id: true },
  });

  if (existing) {
    return {
      isUnique: false,
      message: "NIK sudah terdaftar.",
    };
  }

  return { isUnique: true };
}

// ─── Foto Profil Upload Handler ───────────────────────────────────────────────

/**
 * Menyimpan berkas foto profil kader ke folder public/uploads/kader/
 * Validasi batas ukuran 1 MB dan format .jpg/.png per _Global/02.md §6.9.
 */
export async function saveUploadedFotoKader(
  buffer: Buffer,
  originalFilename: string,
): Promise<string> {
  if (buffer.length > MAX_FOTO_KADER_SIZE) {
    throw new Error(ERROR_FOTO_KADER_SIZE);
  }

  const ext = path.extname(originalFilename).toLowerCase();
  if (!ALLOWED_FOTO_KADER_EXTENSIONS.includes(ext as (typeof ALLOWED_FOTO_KADER_EXTENSIONS)[number])) {
    throw new Error(ERROR_FOTO_KADER_FORMAT);
  }

  return saveUploadedFile({
    buffer,
    originalFilename,
    folder: "kader",
    prefix: "kader",
  });
}

// ─── Create Kader ─────────────────────────────────────────────────────────────

export async function createKader(
  payload: CreateKaderInput,
): Promise<KaderWithDerived> {
  const validated = createKaderSchema.parse(payload);

  // Cek keunikan NIK sebelum insert
  if (validated.nik) {
    const uniqueness = await checkNikKaderUniqueness(validated.nik);
    if (!uniqueness.isUnique) {
      throw new Error(uniqueness.message || "NIK sudah terdaftar.");
    }
  }

  const prismaStatus = toPrismaStatus(validated.status_keaktifan_kader);

  const row = await prisma.kader.create({
    data: {
      nik: validated.nik ?? null,
      nama_kader: validated.nama_kader,
      tanggal_lahir: new Date(validated.tanggal_lahir),
      rt_rw: validated.rt_rw,
      no_hp: validated.no_hp ?? null,
      jabatan: validated.jabatan,
      foto_profil: validated.foto_profil ?? null,
      status_keaktifan_kader: prismaStatus,
    },
  });

  return withDerivedKader(row);
}

// ─── Get Kader ────────────────────────────────────────────────────────────────

export async function getKaderById(id: number): Promise<KaderWithDerived> {
  const row = await prisma.kader.findUniqueOrThrow({
    where: { id },
  });
  return withDerivedKader(row);
}

// ─── List Kader ───────────────────────────────────────────────────────────────

export async function listKader(
  filter: ListKaderFilter = {},
): Promise<KaderWithDerived[]> {
  const {
    rt_rw,
    status_keaktifan_kader: statusKeaktifan,
    nama_kader,
    query,
    limit = 100,
    offset = 0,
  } = filter;

  // Filter status keaktifan: jika "Semua" atau undefined, tampilkan semua
  let statusWhere: status_keaktifan_kader | undefined = undefined;
  if (statusKeaktifan && statusKeaktifan !== "Semua") {
    statusWhere = toPrismaStatus(statusKeaktifan);
  }

  const rows = await prisma.kader.findMany({
    where: {
      ...(rt_rw ? { rt_rw } : {}),
      ...(statusWhere ? { status_keaktifan_kader: statusWhere } : {}),
      ...(query
        ? {
            OR: [
              { nama_kader: { startsWith: query, mode: "insensitive" } },
              { nik: { contains: query } },
              { jabatan: { contains: query, mode: "insensitive" } },
            ],
          }
        : nama_kader
        ? { nama_kader: { startsWith: nama_kader, mode: "insensitive" } }
        : {}),
    },
    orderBy: { id: "asc" },
    take: limit,
    skip: offset,
  });

  return rows.map(withDerivedKader);
}

// ─── Update Kader ─────────────────────────────────────────────────────────────

export async function updateKader(
  id: number,
  payload: UpdateKaderInput,
): Promise<KaderWithDerived> {
  const validated = updateKaderSchema.parse(payload);

  // Jika NIK diperbarui, cek keunikan dengan mengecualikan record sendiri
  if (validated.nik) {
    const uniqueness = await checkNikKaderUniqueness(validated.nik, id);
    if (!uniqueness.isUnique) {
      throw new Error(uniqueness.message || "NIK sudah terdaftar.");
    }
  }

  // Ambil record foto_profil lama jika ada perubahan foto profil
  const existingKader =
    validated.foto_profil !== undefined
      ? await prisma.kader.findUnique({
          where: { id },
          select: { foto_profil: true },
        })
      : null;

  const row = await prisma.kader.update({
    where: { id },
    data: {
      ...(validated.nik !== undefined ? { nik: validated.nik ?? null } : {}),
      ...(validated.nama_kader !== undefined ? { nama_kader: validated.nama_kader } : {}),
      ...(validated.tanggal_lahir !== undefined
        ? { tanggal_lahir: new Date(validated.tanggal_lahir) }
        : {}),
      ...(validated.rt_rw !== undefined ? { rt_rw: validated.rt_rw } : {}),
      ...(validated.no_hp !== undefined ? { no_hp: validated.no_hp } : {}),
      ...(validated.jabatan !== undefined ? { jabatan: validated.jabatan } : {}),
      ...(validated.foto_profil !== undefined ? { foto_profil: validated.foto_profil } : {}),
      ...(validated.status_keaktifan_kader !== undefined
        ? { status_keaktifan_kader: toPrismaStatus(validated.status_keaktifan_kader) }
        : {}),
    },
  });

  // Auto-Delete: jika foto_profil diubah dan berkas lama berbeda dari foto baru, hapus berkas fisik lama
  if (
    validated.foto_profil !== undefined &&
    existingKader?.foto_profil &&
    existingKader.foto_profil !== validated.foto_profil
  ) {
    await deleteUploadedFile(existingKader.foto_profil);
  }

  return withDerivedKader(row);
}

// ─── Update Status Keaktifan Kader ─────────────────────────────────────────────

export async function updateStatusKeaktifanKader(
  id: number,
  payload: UpdateStatusKeaktifanKaderInput,
): Promise<KaderWithDerived> {
  const validated = updateStatusKeaktifanKaderSchema.parse(payload);

  const row = await prisma.kader.update({
    where: { id },
    data: {
      status_keaktifan_kader: toPrismaStatus(validated.status_keaktifan_kader),
    },
  });

  return withDerivedKader(row);
}

// ─── Hapus Data Kader — Soft Delete (_Spesifik/Bidan_User.md §2.4) ─────────────

/**
 * Aksi Hapus TIDAK menghilangkan data kader secara permanen dari arsip penugasan.
 * Backend memperbarui: status_keaktifan_kader = Nonaktif.
 * Riwayat penugasan tetap dipertahankan.
 */
export async function softDeleteKader(id: number): Promise<KaderWithDerived> {
  // Pastikan kader ada
  await prisma.kader.findUniqueOrThrow({
    where: { id },
  });

  const row = await prisma.kader.update({
    where: { id },
    data: {
      status_keaktifan_kader: status_keaktifan_kader.NONAKTIF,
    },
  });

  return withDerivedKader(row);
}

// ─── Hapus Data Kader Fisik / Permanen ─────────────────────────────────────────

/**
 * Menghapus record data kader dari database dan membersihkan berkas foto jika ada.
 * Riwayat penugasan terkait akan di-set null (onDelete: SetNull) dengan snapshot nama tetap terjaga.
 */
export async function deleteKader(id: number): Promise<KaderWithDerived> {
  const existing = await prisma.kader.findUniqueOrThrow({
    where: { id },
  });

  if (existing.foto_profil) {
    await deleteUploadedFile(existing.foto_profil);
  }

  const row = await prisma.kader.delete({
    where: { id },
  });

  return withDerivedKader(row);
}

// ─── Organogram Kader Aktif (Landing Page Section 4.2) ─────────────────────────

export interface KaderOrganogramItem {
  id: number;
  nama_kader: string;
  jabatan: string;
  foto_profil: string | null;
}

/**
 * §4.2.1 Sumber Data dan Filtering:
 * Mengambil hanya kader aktif (status_keaktifan_kader = 'Aktif') untuk Bagan Hierarki Organogram.
 * Proyeksi kolom hanya mencakup 3 atribut kartu kader (§4.2.4): foto_profil, nama_kader, jabatan.
 */
export async function getActiveKaderOrganogram(): Promise<KaderOrganogramItem[]> {
  const rows = await prisma.kader.findMany({
    where: {
      status_keaktifan_kader: status_keaktifan_kader.AKTIF,
    },
    select: {
      id: true,
      nama_kader: true,
      jabatan: true,
      foto_profil: true,
    },
    orderBy: { id: "asc" },
  });

  return rows;
}
