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
  reorderKaderSchema,
  MAX_FOTO_KADER_SIZE,
  ALLOWED_FOTO_KADER_EXTENSIONS,
  ERROR_FOTO_KADER_SIZE,
  ERROR_FOTO_KADER_FORMAT,
  partitionAndGroupKaderByKategoriAndRw,
  flattenKategoriRwGroups,
  type KategoriKader,
  type CreateKaderInput,
  type UpdateKaderInput,
  type UpdateStatusKeaktifanKaderInput,
  type ReorderKaderInput,
} from "@/lib/validations/kader";
import {
  status_keaktifan_kader,
} from "@prisma/client";
import { deleteUploadedFile } from "@/server/upload-cleanup";
import { assertRtRwSelectable } from "@/server/wilayah";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface KaderWithDerived {
  id: number;
  nik: string | null;
  nama_kader: string;
  tanggal_lahir: Date | null;
  rt_rw: string;
  no_hp: string | null;
  jabatan: string;
  kategori_kader: KategoriKader;
  urutan_tampil: number;
  foto_profil: string | null;
  status_keaktifan_kader: "Aktif" | "Nonaktif";
  created_at: Date;
  updated_at: Date | null;
  // Derived attribute (tidak ada di database)
  usia: number | null;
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

function normalizeKategoriKader(kategori?: string | null): KategoriKader {
  return kategori === "Kader K3" ? "Kader K3" : "Kader K2";
}

function withDerivedKader(
  row: Awaited<ReturnType<typeof prisma.kader.findUniqueOrThrow>>,
): KaderWithDerived {
  const refDate = getRefDate();
  const usia = row.tanggal_lahir ? hitungUsia(row.tanggal_lahir, refDate) : null;
  const statusNormalized =
    row.status_keaktifan_kader === "NONAKTIF" ||
    (row.status_keaktifan_kader as string) === "Nonaktif"
      ? ("Nonaktif" as const)
      : ("Aktif" as const);

  return {
    ...row,
    kategori_kader: normalizeKategoriKader(row.kategori_kader),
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
  await assertRtRwSelectable(validated.rt_rw);

  const row = await prisma.$transaction(async (tx) => {
    const agg = await tx.kader.aggregate({
      _max: { urutan_tampil: true },
    });
    const nextUrutan = (agg._max.urutan_tampil ?? 0) + 1;

      return tx.kader.create({
        data: {
          nik: validated.nik ?? null,
          nama_kader: validated.nama_kader,
          tanggal_lahir: validated.tanggal_lahir
            ? new Date(validated.tanggal_lahir)
            : null,
          rt_rw: validated.rt_rw,
          no_hp: validated.no_hp ?? null,
          jabatan: validated.jabatan,
          kategori_kader: validated.kategori_kader,
          urutan_tampil: nextUrutan,
          foto_profil: validated.foto_profil ?? null,
          status_keaktifan_kader: prismaStatus,
        },
      });
    },
    {
      maxWait: 15000,
      timeout: 30000,
    },
  );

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
    limit: rawLimit = 100,
    offset: rawOffset = 0,
  } = filter;

  const limit = Number.isFinite(rawLimit) ? Math.min(100, Math.max(1, rawLimit)) : 100;
  const offset = Number.isFinite(rawOffset) ? Math.max(0, rawOffset) : 0;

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
    orderBy: [{ urutan_tampil: "asc" }, { id: "asc" }],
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

  const { row, oldFotoProfil } = await prisma.$transaction(
    async (tx) => {
      const existingKader = await tx.kader.findUnique({
        where: { id },
        select: { id: true, foto_profil: true, rt_rw: true },
      });

      if (!existingKader) {
        throw new Error("Data kader tidak ditemukan.");
      }

      if (validated.nik) {
        const conflicting = await tx.kader.findFirst({
          where: {
            nik: validated.nik,
            id: { not: id },
          },
          select: { id: true },
        });
        if (conflicting) {
          throw new Error("NIK sudah terdaftar.");
        }
      }

      if (validated.rt_rw !== undefined) {
        await assertRtRwSelectable(validated.rt_rw, {
          allowExisting: existingKader.rt_rw,
          db: tx,
        });
      }

      const updated = await tx.kader.update({
        where: { id },
        data: {
          ...(validated.nik !== undefined ? { nik: validated.nik ?? null } : {}),
          ...(validated.nama_kader !== undefined ? { nama_kader: validated.nama_kader } : {}),
          ...(validated.tanggal_lahir !== undefined
            ? {
                tanggal_lahir: validated.tanggal_lahir
                  ? new Date(validated.tanggal_lahir)
                  : null,
              }
            : {}),
          ...(validated.rt_rw !== undefined ? { rt_rw: validated.rt_rw } : {}),
          ...(validated.no_hp !== undefined ? { no_hp: validated.no_hp } : {}),
          ...(validated.jabatan !== undefined ? { jabatan: validated.jabatan } : {}),
          ...(validated.kategori_kader !== undefined
            ? { kategori_kader: validated.kategori_kader }
            : {}),
          ...(validated.foto_profil !== undefined ? { foto_profil: validated.foto_profil } : {}),
          ...(validated.status_keaktifan_kader !== undefined
            ? { status_keaktifan_kader: toPrismaStatus(validated.status_keaktifan_kader) }
            : {}),
        },
      });

      return { row: updated, oldFotoProfil: existingKader.foto_profil };
    },
    { maxWait: 15000, timeout: 30000 },
  );

  // Auto-Delete: jika foto_profil diubah dan berkas lama berbeda dari foto baru, hapus berkas fisik lama
  if (
    validated.foto_profil !== undefined &&
    oldFotoProfil &&
    oldFotoProfil !== validated.foto_profil
  ) {
    await deleteUploadedFile(oldFotoProfil);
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
  const row = await prisma.kader.delete({
    where: { id },
  });

  if (row.foto_profil) {
    await deleteUploadedFile(row.foto_profil).catch((err) => {
      console.warn("[deleteKader] Gagal menghapus file foto lama:", err);
    });
  }

  return withDerivedKader(row);
}

// ─── Reorder Urutan Tampil Kader ──────────────────────────────────────────────

/**
 * Memperbarui kolom `urutan_tampil` seluruh data kader secara atomik
 * sesuai array ID berurutan.
 */
export async function reorderKader(
  payload: ReorderKaderInput,
): Promise<KaderWithDerived[]> {
  const validated = reorderKaderSchema.parse(payload);

  const rows = await prisma.$transaction(
    async (tx) => {
      const existingRows = await tx.kader.findMany({
        select: { id: true, urutan_tampil: true },
        orderBy: [{ urutan_tampil: "asc" }, { id: "asc" }],
      });

      const existingMap = new Map(existingRows.map((r) => [r.id, r.urutan_tampil]));
      for (const id of validated.orderedIds) {
        if (!existingMap.has(id)) {
          throw new Error(
            "Sebagian data kader tidak ditemukan. Muat ulang halaman sebelum mengurutkan ulang.",
          );
        }
      }

      const orderedIdSet = new Set(validated.orderedIds);
      const remainingIds = existingRows
        .map((r) => r.id)
        .filter((id) => !orderedIdSet.has(id));
      const finalOrderedIds = [...validated.orderedIds, ...remainingIds];

      for (let idx = 0; idx < finalOrderedIds.length; idx++) {
        const id = finalOrderedIds[idx]!;
        const targetUrutan = idx + 1;
        if (existingMap.get(id) !== targetUrutan) {
          await tx.kader.update({
            where: { id },
            data: { urutan_tampil: targetUrutan },
          });
        }
      }

      return tx.kader.findMany({
        orderBy: [{ urutan_tampil: "asc" }, { id: "asc" }],
      });
    },
    {
      maxWait: 15000,
      timeout: 30000,
    },
  );

  return rows.map(withDerivedKader);
}

// ─── Organogram Kader Aktif (Landing Page Section 4.2) ─────────────────────────

export interface KaderOrganogramItem {
  id: number;
  nama_kader: string;
  jabatan: string;
  kategori_kader: KategoriKader;
  rt_rw: string;
  foto_profil: string | null;
}

/**
 * §4.2.1 Sumber Data dan Filtering:
 * Mengambil hanya kader aktif (status_keaktifan_kader = 'Aktif') untuk Bagan Organogram.
 * Urutan kelompok RW dipertahankan konsisten dengan urutan tata letak pada menu Data Kader.
 */
export async function getActiveKaderOrganogram(): Promise<KaderOrganogramItem[]> {
  const rows = await prisma.kader.findMany({
    select: {
      id: true,
      nama_kader: true,
      jabatan: true,
      kategori_kader: true,
      rt_rw: true,
      foto_profil: true,
      status_keaktifan_kader: true,
    },
    orderBy: [{ urutan_tampil: "asc" }, { id: "asc" }],
  });

  const normalized = rows.map((row) => ({
    ...row,
    kategori_kader: normalizeKategoriKader(row.kategori_kader),
  }));

  const groupedAll = partitionAndGroupKaderByKategoriAndRw(normalized);
  const orderedAll = flattenKategoriRwGroups(groupedAll);

  return orderedAll
    .filter(
      (row) =>
        row.status_keaktifan_kader === status_keaktifan_kader.AKTIF ||
        (row.status_keaktifan_kader as string) === "Aktif",
    )
    .map((row) => ({
      id: row.id,
      nama_kader: row.nama_kader,
      jabatan: row.jabatan,
      kategori_kader: row.kategori_kader,
      rt_rw: row.rt_rw,
      foto_profil: row.foto_profil,
    }));
}
