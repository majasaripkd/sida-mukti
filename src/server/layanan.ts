import "server-only";

import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import {
  updateLayananKesehatanSchema,
  MAX_DOKUMENTASI_FILE_SIZE,
  ERROR_DOKUMENTASI_SIZE,
  ERROR_DOKUMENTASI_FORMAT,
  ALLOWED_DOKUMENTASI_EXTENSIONS,
  type UpdateLayananKesehatanInput,
} from "@/lib/validations/schema";
import type { layanan_kesehatan, dokumentasi_beranda } from "@prisma/client";
import { deleteUploadedFile } from "@/server/upload-cleanup";
import { saveUploadedFile } from "@/lib/storage";

/**
 * Mengambil daftar 4 fokus utama layanan kesehatan dari database.
 * Sesuai Dokumen Spesifik §2.1 dan _Global/02.md §14.
 */
export async function getLayananKesehatanList(): Promise<layanan_kesehatan[]> {
  const list = await prisma.layanan_kesehatan.findMany({
    orderBy: { id: "asc" },
  });

  return list;
}

/**
 * Memperbarui judul dan deskripsi fokus layanan kesehatan.
 * Sesuai Dokumen Spesifik §2.4, §2.5, §2.6 dan _Global/02.md §14.3, §14.4, §16.6.
 *
 * - Memvalidasi input melalui skema Zod terpusat (frontend & backend enforcement).
 * - Memperbarui record pada database.
 * - Memanggil revalidatePath("/") untuk memastikan halaman Landing Page publik
 *   otomatis terbarui dengan data terbaru (§2.4 point 6, §5.1).
 */
export async function updateLayananKesehatan(
  id: number,
  data: UpdateLayananKesehatanInput,
): Promise<layanan_kesehatan> {
  // Validasi Backend (Enforcement terhadap constraint Zod terpusat)
  const validated = updateLayananKesehatanSchema.parse(data);

  // Pastikan record dengan id tersebut ada
  const existing = await prisma.layanan_kesehatan.findUnique({
    where: { id },
  });

  if (!existing) {
    throw new Error(`Data layanan kesehatan dengan ID ${id} tidak ditemukan.`);
  }

  // Update record
  const updated = await prisma.layanan_kesehatan.update({
    where: { id },
    data: {
      judul_layanan: validated.judul_layanan,
      deskripsi_layanan: validated.deskripsi_layanan,
      updated_at: new Date(),
    },
  });

  // Pembaruan cache landing page & bidan layanan
  try {
    revalidatePath("/");
    revalidatePath("/bidan/layanan");
    revalidatePath("/bidan/layanan/layanan-kesehatan");
  } catch (error) {
    // Pada context test runner, revalidatePath Next.js mungkin tidak tersedia
    console.warn("revalidatePath skipped in current context:", error);
  }

  return updated;
}

// ─── dokumentasi_beranda ──────────────────────────────────────────────────────

const CANONICAL_PLACEHOLDERS: Record<number, string> = {
  1: "/dokumentasi/placeholder-1.jpg",
  2: "/dokumentasi/placeholder-2.jpg",
  3: "/dokumentasi/placeholder-3.jpg",
  4: "/dokumentasi/placeholder-4.jpg",
  5: "/dokumentasi/placeholder-5.jpg",
};

/**
 * Mengambil daftar 5 slot foto dokumentasi beranda dari basis data.
 * Memastikan tepat 5 record slot 1 sampai 5 secara idempotent per _Global/02.md §15.2.
 */
export async function getDokumentasiBerandaList(): Promise<dokumentasi_beranda[]> {
  let list = await prisma.dokumentasi_beranda.findMany({
    orderBy: { slot_urutan: "asc" },
  });

  // Jika belum ada 5 slot, lakukan provisioning idempotent canonical
  if (list.length < 5) {
    for (const slot of [1, 2, 3, 4, 5]) {
      const exists = list.some((item) => item.slot_urutan === slot);
      if (!exists) {
        await prisma.dokumentasi_beranda.upsert({
          where: { slot_urutan: slot },
          update: {},
          create: {
            slot_urutan: slot,
            foto_path: CANONICAL_PLACEHOLDERS[slot] || `/dokumentasi/placeholder-${slot}.jpg`,
          },
        });
      }
    }

    list = await prisma.dokumentasi_beranda.findMany({
      orderBy: { slot_urutan: "asc" },
    });
  }

  // Verifikasi ketersediaan berkas fisik upload untuk mencegah broken image jika file terhapus/hilang
  const verifiedList = await Promise.all(
    list.map(async (item) => {
      if (item.foto_path?.startsWith("/uploads/")) {
        try {
          const cleanPath = item.foto_path.startsWith("/")
            ? item.foto_path.slice(1)
            : item.foto_path;
          const diskPath = path.resolve(process.cwd(), "public", cleanPath);
          const stat = await fs.stat(diskPath);
          if (!stat.isFile() || stat.size === 0) {
            return {
              ...item,
              foto_path: CANONICAL_PLACEHOLDERS[item.slot_urutan] || `/dokumentasi/placeholder-${item.slot_urutan}.jpg`,
            };
          }
        } catch {
          // Berkas fisik tidak ditemukan di storage lokal -> fallback aman ke canonical placeholder
          return {
            ...item,
            foto_path: CANONICAL_PLACEHOLDERS[item.slot_urutan] || `/dokumentasi/placeholder-${item.slot_urutan}.jpg`,
          };
        }
      }
      return item;
    }),
  );

  return verifiedList;
}

/**
 * Menyimpan berkas foto dokumentasi baru hasil upload dari Bidan.
 *
 * Dokumen Spesifik §4.5, §4.6, §4.7 & _Global/02.md §15.3, §16.6:
 * - Menerima slot 1 sampai 5.
 * - Format file hanya .jpg dan .png.
 * - Ukuran maksimal 1 MB (1,048,576 bytes). Jika melebihi, throw "Batas max file 1 MB".
 * - Berkas disimpan pada folder public/uploads/dokumentasi/
 * - Field foto_path diperbarui pada tabel dokumentasi_beranda.
 * - revalidatePath dipanggil untuk pembaruan instan landing page & bidan layanan.
 */
export async function saveUploadedDokumentasi(
  slot_urutan: number,
  buffer: Buffer,
  originalFilename: string,
): Promise<dokumentasi_beranda> {
  // 1. Validasi slot
  if (![1, 2, 3, 4, 5].includes(slot_urutan)) {
    throw new Error("Slot urutan foto hanya boleh 1, 2, 3, 4, atau 5.");
  }

  // 2. Validasi ukuran file backend (maksimal 1 MB per §4.5, §4.6)
  if (buffer.length > MAX_DOKUMENTASI_FILE_SIZE) {
    throw new Error(ERROR_DOKUMENTASI_SIZE);
  }

  // 3. Validasi format/ekstensi file backend (hanya .jpg / .png)
  const ext = path.extname(originalFilename).toLowerCase();
  if (!(ALLOWED_DOKUMENTASI_EXTENSIONS as readonly string[]).includes(ext)) {
    throw new Error(ERROR_DOKUMENTASI_FORMAT);
  }

  // 4. Ambil record dokumentasi lama untuk mendeteksi berkas fisik yang perlu dibersihkan
  const existingDoc = await prisma.dokumentasi_beranda.findUnique({
    where: { slot_urutan },
    select: { foto_path: true },
  });

  // 5. Simpan file baru melalui abstraksi storage terpadu (Lokal vs Cloud)
  const safeExt = ext === ".jpeg" ? ".jpg" : ext;
  const fileName = `dokumentasi-slot-${slot_urutan}-${Date.now()}${safeExt}`;

  const publicFotoPath = await saveUploadedFile({
    buffer,
    originalFilename,
    folder: "dokumentasi",
    customFilename: fileName,
  });

  // 7. Update database record dokumentasi_beranda
  const updated = await prisma.dokumentasi_beranda.upsert({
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

  // 8. Auto-Delete: jika ada berkas lama dan berbeda dari file baru, hapus berkas fisik lamanya
  if (existingDoc?.foto_path && existingDoc.foto_path !== publicFotoPath) {
    await deleteUploadedFile(existingDoc.foto_path);
  }

  // 9. Invalidate cache Next.js untuk landing page & bidan layanan
  try {
    revalidatePath("/");
    revalidatePath("/bidan/layanan");
    revalidatePath("/bidan/layanan/dokumentasi");
  } catch (error) {
    console.warn("revalidatePath skipped in current context:", error);
  }

  return updated;
}
