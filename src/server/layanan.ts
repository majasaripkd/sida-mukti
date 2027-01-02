import "server-only";

import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { detectImageMagicBytes } from "@/lib/security";
import {
  createLayananKesehatanSchema,
  updateLayananKesehatanSchema,
  dokumentasiSlotSchema,
  DEFAULT_LAYANAN_ICON_KEY,
  MAX_LAYANAN_KESEHATAN_ITEMS,
  MAX_DOKUMENTASI_ITEMS,
  MAX_DOKUMENTASI_SLOT_VALUE,
  MAX_DOKUMENTASI_FILE_SIZE,
  ERROR_DOKUMENTASI_SIZE,
  ERROR_DOKUMENTASI_FORMAT,
  ALLOWED_DOKUMENTASI_EXTENSIONS,
  type CreateLayananKesehatanInput,
  type UpdateLayananKesehatanInput,
} from "@/lib/validations/schema";
import type { layanan_kesehatan, dokumentasi_beranda } from "@prisma/client";
import { deleteUploadedFile } from "@/server/upload-cleanup";
import { saveUploadedFile } from "@/lib/storage";

// ─── Error Classes ────────────────────────────────────────────────────────────

export class LayananNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LayananNotFoundError";
  }
}

export class LayananLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LayananLimitError";
  }
}

export class DokumentasiNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DokumentasiNotFoundError";
  }
}

export class DokumentasiLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DokumentasiLimitError";
  }
}

function safeRevalidateLayananPaths(): void {
  try {
    revalidatePath("/");
    revalidatePath("/bidan/layanan");
    revalidatePath("/bidan/layanan/layanan-kesehatan");
  } catch (error) {
    console.warn("revalidatePath skipped in current context:", error);
  }
}

function safeRevalidateDokumentasiPaths(): void {
  try {
    revalidatePath("/");
    revalidatePath("/bidan/layanan");
    revalidatePath("/bidan/layanan/dokumentasi");
  } catch (error) {
    console.warn("revalidatePath skipped in current context:", error);
  }
}

// ─── layanan_kesehatan ────────────────────────────────────────────────────────

/**
 * Mengambil seluruh daftar layanan kesehatan dari database (dinamis, boleh 0 baris).
 * Diurutkan berdasarkan urutan_tampil ASC lalu id ASC.
 */
export async function getLayananKesehatanList(): Promise<layanan_kesehatan[]> {
  return prisma.layanan_kesehatan.findMany({
    orderBy: [{ urutan_tampil: "asc" }, { id: "asc" }],
  });
}

/**
 * Menambahkan layanan kesehatan dinamis baru.
 * - kategori_layanan diset null (PostgreSQL mengizinkan banyak NULL pada indeks UNIQUE).
 * - urutan_tampil otomatis diisi (MAX saat ini + 1).
 * - Dibatasi batas atas lunak MAX_LAYANAN_KESEHATAN_ITEMS (20 layanan).
 */
export async function createLayananKesehatan(
  data: CreateLayananKesehatanInput,
): Promise<layanan_kesehatan> {
  const validated = createLayananKesehatanSchema.parse(data);

  const created = await prisma.$transaction(async (tx) => {
    const count = await tx.layanan_kesehatan.count();
    if (count >= MAX_LAYANAN_KESEHATAN_ITEMS) {
      throw new LayananLimitError(
        `Batas maksimal ${MAX_LAYANAN_KESEHATAN_ITEMS} layanan kesehatan tercapai.`,
      );
    }

    const aggregate = await tx.layanan_kesehatan.aggregate({
      _max: { urutan_tampil: true },
    });
    const nextUrutan = (aggregate._max.urutan_tampil ?? 0) + 1;

    return tx.layanan_kesehatan.create({
      data: {
        kategori_layanan: null,
        judul_layanan: validated.judul_layanan,
        deskripsi_layanan: validated.deskripsi_layanan,
        urutan_tampil: nextUrutan,
        label_fokus: validated.label_fokus ?? null,
        ikon_key: validated.ikon_key ?? DEFAULT_LAYANAN_ICON_KEY,
        updated_at: new Date(),
      },
    });
  });

  safeRevalidateLayananPaths();
  return created;
}

/**
 * Memperbarui judul, deskripsi, serta opsional label singkat & ikon layanan kesehatan.
 * - Mempertahankan nilai label_fokus dan ikon_key lama jika field tidak disertakan.
 */
export async function updateLayananKesehatan(
  id: number,
  data: UpdateLayananKesehatanInput,
): Promise<layanan_kesehatan> {
  const validated = updateLayananKesehatanSchema.parse(data);

  const existing = await prisma.layanan_kesehatan.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new LayananNotFoundError(
      `Data layanan kesehatan dengan ID ${id} tidak ditemukan.`,
    );
  }

  const updateData: {
    judul_layanan: string;
    deskripsi_layanan: string;
    label_fokus?: string | null;
    ikon_key?: string | null;
    updated_at: Date;
  } = {
    judul_layanan: validated.judul_layanan,
    deskripsi_layanan: validated.deskripsi_layanan,
    updated_at: new Date(),
  };

  if (validated.label_fokus !== undefined) {
    updateData.label_fokus = validated.label_fokus;
  }

  if (validated.ikon_key !== undefined) {
    updateData.ikon_key = validated.ikon_key;
  }

  const updated = await prisma.layanan_kesehatan.update({
    where: { id },
    data: updateData,
  });

  safeRevalidateLayananPaths();
  return updated;
}

/**
 * Menghapus satu record layanan kesehatan berdasarkan ID.
 */
export async function deleteLayananKesehatan(
  id: number,
): Promise<layanan_kesehatan> {
  const existing = await prisma.layanan_kesehatan.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new LayananNotFoundError(
      `Data layanan kesehatan dengan ID ${id} tidak ditemukan.`,
    );
  }

  const deleted = await prisma.layanan_kesehatan.delete({
    where: { id },
  });

  safeRevalidateLayananPaths();
  return deleted;
}

// ─── dokumentasi_beranda ──────────────────────────────────────────────────────

const CANONICAL_PLACEHOLDERS: Record<number, string> = {
  1: "/dokumentasi/placeholder-1.jpg",
  2: "/dokumentasi/placeholder-2.jpg",
  3: "/dokumentasi/placeholder-3.jpg",
  4: "/dokumentasi/placeholder-4.jpg",
  5: "/dokumentasi/placeholder-5.jpg",
};

function validateDokumentasiBufferAndName(
  buffer: Buffer,
  originalFilename: string,
): { safeExt: string } {
  if (buffer.length > MAX_DOKUMENTASI_FILE_SIZE) {
    throw new Error(ERROR_DOKUMENTASI_SIZE);
  }

  const ext = path.extname(originalFilename).toLowerCase();
  if (!(ALLOWED_DOKUMENTASI_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new Error(ERROR_DOKUMENTASI_FORMAT);
  }

  const magicType = detectImageMagicBytes(buffer);
  if (!magicType) {
    throw new Error(ERROR_DOKUMENTASI_FORMAT);
  }

  return { safeExt: magicType === "png" ? ".png" : ".jpg" };
}

/**
 * Mengambil seluruh daftar foto dokumentasi beranda dari database secara dinamis.
 * Tidak melakukan auto-upsert 5 slot sehingga foto yang sudah dihapus tidak muncul kembali.
 */
export async function getDokumentasiBerandaList(): Promise<dokumentasi_beranda[]> {
  const list = await prisma.dokumentasi_beranda.findMany({
    orderBy: { slot_urutan: "asc" },
  });

  // Verifikasi ketersediaan berkas fisik upload lokal untuk mencegah broken image
  const verifiedList = await Promise.all(
    list.map(async (item) => {
      if (item.foto_path?.startsWith("/uploads/")) {
        try {
          const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
          const cleanPath = item.foto_path.startsWith("/")
            ? item.foto_path.slice(1)
            : item.foto_path;
          const diskPath = path.resolve(process.cwd(), "public", cleanPath);
          if (!diskPath.startsWith(uploadsRoot + path.sep)) {
            return {
              ...item,
              foto_path: CANONICAL_PLACEHOLDERS[item.slot_urutan] ?? "",
            };
          }
          const stat = await fs.stat(diskPath);
          if (!stat.isFile() || stat.size === 0) {
            return {
              ...item,
              foto_path: CANONICAL_PLACEHOLDERS[item.slot_urutan] ?? "",
            };
          }
        } catch {
          return {
            ...item,
            foto_path: CANONICAL_PLACEHOLDERS[item.slot_urutan] ?? "",
          };
        }
      }
      return item;
    }),
  );

  return verifiedList;
}

/**
 * Menambahkan foto dokumentasi beranda baru dengan slot_urutan otomatis (MAX + 1).
 * Dilengkapi rollback aman (hapus file yang baru diunggah) bila penulisan database gagal.
 */
export async function createNewDokumentasi(
  buffer: Buffer,
  originalFilename: string,
): Promise<dokumentasi_beranda> {
  const { safeExt } = validateDokumentasiBufferAndName(buffer, originalFilename);

  let created: dokumentasi_beranda | null = null;
  let uploadedPath: string | null = null;
  let lastError: unknown = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    const preflight = await prisma.$transaction(async (tx) => {
      const count = await tx.dokumentasi_beranda.count();
      if (count >= MAX_DOKUMENTASI_ITEMS) {
        throw new DokumentasiLimitError(
          `Batas maksimal ${MAX_DOKUMENTASI_ITEMS} foto dokumentasi tercapai.`,
        );
      }
      const aggregate = await tx.dokumentasi_beranda.aggregate({
        _max: { slot_urutan: true },
      });
      const candidateSlot = (aggregate._max.slot_urutan ?? 0) + 1;
      if (candidateSlot > MAX_DOKUMENTASI_SLOT_VALUE) {
        throw new Error("Slot urutan foto sudah mencapai batas maksimum database.");
      }
      return candidateSlot;
    });

    const randomSuffix = crypto.randomBytes(6).toString("hex");
    const fileName = `dokumentasi-slot-${preflight}-${Date.now()}-${randomSuffix}${safeExt}`;
    const publicFotoPath = await saveUploadedFile({
      buffer,
      originalFilename,
      folder: "dokumentasi",
      customFilename: fileName,
    });
    uploadedPath = publicFotoPath;

    try {
      created = await prisma.$transaction(async (tx) => {
        const count = await tx.dokumentasi_beranda.count();
        if (count >= MAX_DOKUMENTASI_ITEMS) {
          throw new DokumentasiLimitError(
            `Batas maksimal ${MAX_DOKUMENTASI_ITEMS} foto dokumentasi tercapai.`,
          );
        }
        return tx.dokumentasi_beranda.create({
          data: {
            slot_urutan: preflight,
            foto_path: publicFotoPath,
            updated_at: new Date(),
          },
        });
      });
      break;
    } catch (error) {
      lastError = error;
      await deleteUploadedFile(publicFotoPath).catch(() => false);
      uploadedPath = null;
      const code =
        error && typeof error === "object" && "code" in error
          ? String((error as { code?: unknown }).code)
          : "";
      if (code === "P2002" && attempt < 2) {
        continue;
      }
      break;
    }
  }

  if (!created) {
    if (uploadedPath) {
      await deleteUploadedFile(uploadedPath).catch(() => false);
    }
    throw lastError instanceof Error
      ? lastError
      : new Error("Gagal menyimpan data foto dokumentasi ke database.");
  }

  safeRevalidateDokumentasiPaths();
  return created;
}

/**
 * Menyimpan berkas foto dokumentasi untuk slot_urutan tertentu (update foto / upsert slot).
 * - Tidak lagi mengunci slot 1–5; menerima integer positif yang valid (1..32767).
 * - Format file hanya .jpg/.jpeg/.png, ukuran maksimal 1 MB.
 * - Membersihkan berkas lama secara aman melalui abstraksi storage terpadu.
 */
export async function saveUploadedDokumentasi(
  slot_urutan: number,
  buffer: Buffer,
  originalFilename: string,
): Promise<dokumentasi_beranda> {
  // 1. Validasi slot urutan dinamis
  const slotValidation = dokumentasiSlotSchema.safeParse(slot_urutan);
  if (!slotValidation.success) {
    throw new Error(
      slotValidation.error.errors[0]?.message ??
        "Slot urutan foto tidak valid.",
    );
  }

  // 2. Validasi ukuran & format file backend
  const { safeExt } = validateDokumentasiBufferAndName(buffer, originalFilename);

  // 3. Ambil record dokumentasi lama untuk mendeteksi berkas fisik yang perlu dibersihkan
  const existingDoc = await prisma.dokumentasi_beranda.findUnique({
    where: { slot_urutan },
    select: { foto_path: true },
  });

  // Jika slot belum ada, pastikan total foto tidak melampaui batas atas lunak
  if (!existingDoc) {
    const count = await prisma.dokumentasi_beranda.count();
    if (count >= MAX_DOKUMENTASI_ITEMS) {
      throw new DokumentasiLimitError(
        `Batas maksimal ${MAX_DOKUMENTASI_ITEMS} foto dokumentasi tercapai.`,
      );
    }
  }

  // 4. Simpan file baru melalui abstraksi storage terpadu (Lokal vs Cloud)
  const randomSuffix = crypto.randomBytes(6).toString("hex");
  const fileName = `dokumentasi-slot-${slot_urutan}-${Date.now()}-${randomSuffix}${safeExt}`;

  const publicFotoPath = await saveUploadedFile({
    buffer,
    originalFilename,
    folder: "dokumentasi",
    customFilename: fileName,
  });

  // 5. Update atau create record dokumentasi_beranda
  let updated: dokumentasi_beranda;
  try {
    updated = await prisma.dokumentasi_beranda.upsert({
      where: { slot_urutan },
      update: {
        foto_path: publicFotoPath,
        updated_at: new Date(),
      },
      create: {
        slot_urutan,
        foto_path: publicFotoPath,
        updated_at: new Date(),
      },
    });
  } catch (error) {
    await deleteUploadedFile(publicFotoPath).catch(() => false);
    throw error;
  }

  // 6. Auto-Delete: jika ada berkas lama dan berbeda dari file baru, hapus berkas fisik lamanya
  if (existingDoc?.foto_path && existingDoc.foto_path !== publicFotoPath) {
    await deleteUploadedFile(existingDoc.foto_path).catch(() => false);
  }

  // 7. Invalidate cache Next.js
  safeRevalidateDokumentasiPaths();

  return updated;
}

/**
 * Menghapus record foto dokumentasi dari database dan membersihkan file fisiknya secara aman.
 * Tidak menghapus aset placeholder/sistem bawaan (dilindungi oleh deleteUploadedFile).
 */
export async function deleteDokumentasiBeranda(identifier: {
  id?: number;
  slot_urutan?: number;
}): Promise<dokumentasi_beranda> {
  const existing = identifier.id
    ? await prisma.dokumentasi_beranda.findUnique({ where: { id: identifier.id } })
    : identifier.slot_urutan
      ? await prisma.dokumentasi_beranda.findUnique({
          where: { slot_urutan: identifier.slot_urutan },
        })
      : null;

  if (!existing) {
    throw new DokumentasiNotFoundError("Data foto dokumentasi tidak ditemukan.");
  }

  const deleted = await prisma.dokumentasi_beranda.delete({
    where: { id: existing.id },
  });

  if (existing.foto_path) {
    try {
      await deleteUploadedFile(existing.foto_path);
    } catch (cleanupErr) {
      console.warn(
        "[deleteDokumentasiBeranda] Pembersihan file fisik gagal (diabaikan):",
        cleanupErr,
      );
    }
  }

  safeRevalidateDokumentasiPaths();
  return deleted;
}
