/**
 * Business Logic Layer — Profil Bidan
 *
 * Mengimplementasikan Dokumen Spesifik _Spesifik/Bidan_User.md §5:
 *   - §5.1 Tampilan Profil Bidan
 *   - §5.2 Tombol Edit
 *   - §5.3 Foto Profil dan Placeholder
 *   - §5.4 Sinkronisasi Data Kontak Landing Page
 *   - §5.5 Sinkronisasi Email Bidan dengan Akun Modul
 *
 * Serta Global Reference:
 *   - _Global/01.md §14.5, §19.5, §20.1, §20.2, §24
 *   - _Global/02.md §8 (TABEL bidan), §9 (TABEL akun_modul), §16.2 (Sinkronisasi & Atomic Transaction), §16.6
 *   - _Global/03.md §14.2 (Label Nama), §15.1, §17.2, §18
 *
 * server-only: dilarang diimpor oleh Client Components.
 */

import "server-only";

import path from "node:path";
import bcrypt from "bcryptjs";
import prisma from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { hitungUsia, getRefDate } from "@/lib/usia";
import { revalidatePath } from "next/cache";
import { deleteUploadedFile } from "@/server/upload-cleanup";
import { assertRtRwSelectable } from "@/server/wilayah";
import {
  updateBidanSchema,
  gantiBidanSchema,
  MAX_FOTO_BIDAN_SIZE,
  ALLOWED_FOTO_BIDAN_EXTENSIONS,
  ERROR_FOTO_BIDAN_SIZE,
  ERROR_FOTO_BIDAN_FORMAT,
  type UpdateBidanInput,
  type GantiBidanInput,
} from "@/lib/validations/bidan";

// ─── Types ────────────────────────────────────────────────────────────────────

export interface BidanWithDerived {
  id: number;
  nik: string;
  nama_bidan: string;
  tanggal_lahir: Date;
  alamat: string;
  rt_rw: string;
  no_hp: string;
  email: string;
  foto_profil: string | null;
  created_at: Date;
  updated_at: Date | null;
  // Derived attribute (tidak ada pada skema fisik tabel bidan)
  usia: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function withDerivedBidan(
  row: Awaited<ReturnType<typeof prisma.bidan.findFirstOrThrow>>,
): BidanWithDerived {
  const refDate = getRefDate();
  const usia = hitungUsia(row.tanggal_lahir, refDate);
  return {
    ...row,
    usia,
  };
}

// ─── Query Functions ──────────────────────────────────────────────────────────

/**
 * Mengambil data profil record Bidan canonical (§8, _Global/02.md §8.12).
 *
 * Tabel bidan wajib memiliki tepat satu record canonical Bidan yang berpasangan
 * dengan akun_modul bernama "Bidan".
 * Mengembalikan data lengkap beserta derived attribute `usia` (dalam satuan tahun).
 */
export async function getBidanProfile(): Promise<BidanWithDerived | null> {
  const bidanRecord = await prisma.bidan.findFirst({
    orderBy: { id: "asc" },
  });

  if (!bidanRecord) {
    return null;
  }

  return withDerivedBidan(bidanRecord);
}

// ─── Foto Profil Upload Handler ───────────────────────────────────────────────

/**
 * Menyimpan berkas foto profil Bidan ke folder public/uploads/bidan/
 * Validasi batas ukuran 1 MB dan format .jpg/.png per §5.3 dan _Global/02.md §8.10.
 */
export async function saveUploadedFotoBidan(
  buffer: Buffer,
  originalFilename: string,
): Promise<string> {
  if (buffer.length > MAX_FOTO_BIDAN_SIZE) {
    throw new Error(ERROR_FOTO_BIDAN_SIZE);
  }

  const ext = path.extname(originalFilename).toLowerCase();
  if (
    !ALLOWED_FOTO_BIDAN_EXTENSIONS.includes(
      ext as (typeof ALLOWED_FOTO_BIDAN_EXTENSIONS)[number],
    )
  ) {
    throw new Error(ERROR_FOTO_BIDAN_FORMAT);
  }

  return saveUploadedFile({
    buffer,
    originalFilename,
    folder: "bidan",
    prefix: "bidan",
  });
}

// ─── Mutation Functions ───────────────────────────────────────────────────────

/**
 * Memperbarui data profil Bidan (§5.1–§5.5).
 *
 * Alur Bisnis & Technical Contract:
 * 1. Validasi Zod terpusat updateBidanSchema (§19.5).
 * 2. Cek eksistensi record canonical Bidan.
 * 3. Jika email berubah:
 *    - Validasi ketersediaan email baru terhadap tabel akun_modul (di luar nama_modul='Bidan')
 *      untuk mencegah Unique Constraint violation (§5.5, Global 02 §9.3).
 *    - Validasi ketersediaan email terhadap tabel bidan (di luar id bidan saat ini).
 * 4. Eksekusi Atomic Transaction (prisma.$transaction):
 *    - Memperbarui tabel `bidan`.
 *    - Sinkronisasi dua arah ke `akun_modul.email_modul` (nama_modul='Bidan') dengan klausa
 *      anti-rekursi (IS DISTINCT FROM) (§5.5, Global 02 §9.3, §16.2).
 * 5. Revalidasi path:
 *    - `/` (Landing Page Kontak: no_hp & email) (§5.4).
 *    - `/bidan/user` (Halaman Menu User Bidan).
 * 6. Mengembalikan record Bidan dengan kalkulasi derived attribute `usia`.
 */
export async function updateBidanProfile(
  payload: UpdateBidanInput,
): Promise<BidanWithDerived> {
  const validated = updateBidanSchema.parse(payload);

  const existingBidan = await prisma.bidan.findFirst({
    orderBy: { id: "asc" },
  });

  if (!existingBidan) {
    throw new Error("Data profil Bidan tidak ditemukan.");
  }

  if (validated.rt_rw !== undefined) {
    await assertRtRwSelectable(validated.rt_rw, {
      allowExisting: existingBidan.rt_rw,
    });
  }

  // 1. Validasi keunikan NIK jika NIK diubah (§8.2)
  if (validated.nik && validated.nik !== existingBidan.nik) {
    const conflictingNik = await prisma.bidan.findFirst({
      where: {
        nik: validated.nik,
        id: { not: existingBidan.id },
      },
      select: { id: true },
    });

    if (conflictingNik) {
      throw new Error("NIK sudah terdaftar pada data Bidan lain.");
    }
  }

  // 2. Validasi ketersediaan email jika email diubah (§5.5, Global 02 §9.3)
  if (validated.email && validated.email !== existingBidan.email) {
    // Pastikan belum digunakan oleh akun modul lain
    const conflictingAccount = await prisma.akun_modul.findFirst({
      where: {
        email_modul: validated.email,
        nama_modul: { not: "Bidan" },
      },
      select: { id: true, nama_modul: true },
    });

    if (conflictingAccount) {
      throw new Error("Email sudah digunakan oleh akun modul lain.");
    }

    // Pastikan belum digunakan oleh record bidan lain (jika ada)
    const conflictingBidan = await prisma.bidan.findFirst({
      where: {
        email: validated.email,
        id: { not: existingBidan.id },
      },
      select: { id: true },
    });

    if (conflictingBidan) {
      throw new Error("Email sudah terdaftar.");
    }
  }

  // 3. Atomic Transaction: sinkronisasi bidan.email <-> akun_modul.email_modul
  const updatedBidan = await prisma.$transaction(async (tx) => {
    // Siapkan payload update field yang diberikan
    const dataToUpdate: Record<string, unknown> = {};

    if (validated.nik !== undefined) {
      dataToUpdate.nik = validated.nik;
    }
    if (validated.nama_bidan !== undefined) {
      dataToUpdate.nama_bidan = validated.nama_bidan;
    }
    if (validated.tanggal_lahir !== undefined) {
      dataToUpdate.tanggal_lahir = new Date(validated.tanggal_lahir);
    }
    if (validated.alamat !== undefined) {
      dataToUpdate.alamat = validated.alamat;
    }
    if (validated.rt_rw !== undefined) {
      dataToUpdate.rt_rw = validated.rt_rw;
    }
    if (validated.no_hp !== undefined) {
      dataToUpdate.no_hp = validated.no_hp;
    }
    if (validated.email !== undefined) {
      dataToUpdate.email = validated.email;
    }
    if (validated.foto_profil !== undefined) {
      dataToUpdate.foto_profil = validated.foto_profil;
    }

    const resBidan = await tx.bidan.update({
      where: { id: existingBidan.id },
      data: dataToUpdate,
    });

    // Sinkronisasi eksplisit dua arah ke akun_modul (nama_modul = 'Bidan')
    // jika trigger DB belum terpasang atau untuk memastikan atomisitas di level ORM
    if (validated.email && validated.email !== existingBidan.email) {
      await tx.akun_modul.updateMany({
        where: {
          nama_modul: "Bidan",
          email_modul: { not: validated.email }, // Anti-rekursi guard
        },
        data: {
          email_modul: validated.email,
        },
      });
    }

    // Sinkronisasi otomatis dengan anggota bertanda is_bidan = TRUE pada struktur_organisasi (revisi.md Bagian D)
    await tx.struktur_organisasi.updateMany({
      where: { is_bidan: true },
      data: {
        ...(validated.nama_bidan ? { nama_anggota: validated.nama_bidan } : {}),
        ...(validated.foto_profil !== undefined ? { foto_profil: validated.foto_profil } : {}),
        ...(validated.no_hp ? { no_hp: validated.no_hp } : {}),
        ...(validated.nik ? { nik: validated.nik } : {}),
      },
    });

    return resBidan;
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  // Auto-Delete: jika foto_profil diperbarui dan berbeda dari foto lama, hapus berkas fisik lama
  if (
    validated.foto_profil !== undefined &&
    existingBidan.foto_profil &&
    existingBidan.foto_profil !== validated.foto_profil
  ) {
    await deleteUploadedFile(existingBidan.foto_profil);
  }

  // 3. Revalidasi halaman terkait (§5.4)
  try {
    revalidatePath("/");
    revalidatePath("/bidan/user");
    revalidatePath("/bidan/user/profile");
    revalidatePath("/bidan/user/struktur-organisasi");
    revalidatePath("/bidan/user/rolling-tugas");
  } catch {
    // Fallback di non-request/test context
  }

  return withDerivedBidan(updatedBidan);
}

/**
 * Melakukan serah terima jabatan / pergantian personil Bidan baru.
 *
 * Alur:
 * 1. Validasi skema Zod terpusat gantiBidanSchema.
 * 2. Verifikasi kata sandi akun Bidan saat ini via bcrypt.compare.
 * 3. Validasi keunikan NIK baru terhadap Bidan lain.
 * 4. Validasi keunikan email baru terhadap akun modul lain dan bidan lain.
 * 5. Atomic Transaction: perbarui data Bidan (termasuk NIK) dan sinkronkan email modul.
 * 6. Revalidasi path / dan /bidan/user.
 * 7. Kembalikan record Bidan dengan derived usia.
 */
export async function gantiBidanProfile(
  payload: GantiBidanInput,
): Promise<BidanWithDerived> {
  const validated = gantiBidanSchema.parse(payload);

  const existingBidan = await prisma.bidan.findFirst({
    orderBy: { id: "asc" },
  });

  if (!existingBidan) {
    throw new Error("Data profil Bidan tidak ditemukan.");
  }

  if (validated.rt_rw !== undefined) {
    await assertRtRwSelectable(validated.rt_rw, {
      allowExisting: existingBidan.rt_rw,
    });
  }

  // 1. Verifikasi kata sandi akun Bidan saat ini untuk otorisasi serah terima jabatan
  const akunBidan = await prisma.akun_modul.findFirst({
    where: { nama_modul: "Bidan" },
  });

  if (!akunBidan) {
    throw new Error("Akun modul Bidan tidak ditemukan.");
  }

  const isPasswordMatch = await bcrypt.compare(
    validated.password_konfirmasi,
    akunBidan.password,
  );

  if (!isPasswordMatch) {
    throw new Error("Kata sandi akun salah. Otorisasi serah terima jabatan ditolak.");
  }

  // 2. Validasi keunikan NIK baru terhadap Bidan lain
  if (validated.nik !== existingBidan.nik) {
    const conflictingNik = await prisma.bidan.findFirst({
      where: {
        nik: validated.nik,
        id: { not: existingBidan.id },
      },
      select: { id: true },
    });

    if (conflictingNik) {
      throw new Error("NIK sudah terdaftar pada data Bidan lain.");
    }
  }

  // 3. Validasi keunikan email baru
  if (validated.email !== existingBidan.email) {
    const conflictingAccount = await prisma.akun_modul.findFirst({
      where: {
        email_modul: validated.email,
        nama_modul: { not: "Bidan" },
      },
      select: { id: true },
    });

    if (conflictingAccount) {
      throw new Error("Email sudah digunakan oleh akun modul lain.");
    }

    const conflictingBidan = await prisma.bidan.findFirst({
      where: {
        email: validated.email,
        id: { not: existingBidan.id },
      },
      select: { id: true },
    });

    if (conflictingBidan) {
      throw new Error("Email sudah terdaftar.");
    }
  }

  // 4. Eksekusi Atomic Transaction untuk memperbarui profil & sinkronisasi email
  const updatedBidan = await prisma.$transaction(async (tx) => {
    const resBidan = await tx.bidan.update({
      where: { id: existingBidan.id },
      data: {
        nik: validated.nik,
        nama_bidan: validated.nama_bidan,
        tanggal_lahir: new Date(validated.tanggal_lahir),
        alamat: validated.alamat,
        rt_rw: validated.rt_rw,
        no_hp: validated.no_hp,
        email: validated.email,
        foto_profil:
          validated.foto_profil !== undefined
            ? validated.foto_profil
            : existingBidan.foto_profil,
      },
    });

    // Sinkronkan email baru ke akun_modul Bidan
    await tx.akun_modul.updateMany({
      where: {
        nama_modul: "Bidan",
        email_modul: { not: validated.email },
      },
      data: {
        email_modul: validated.email,
      },
    });

    // Sinkronkan data serah terima Bidan baru ke struktur_organisasi (revisi.md Bagian D)
    await tx.struktur_organisasi.updateMany({
      where: { is_bidan: true },
      data: {
        nama_anggota: validated.nama_bidan,
        foto_profil:
          validated.foto_profil !== undefined
            ? validated.foto_profil
            : existingBidan.foto_profil,
        no_hp: validated.no_hp,
        nik: validated.nik,
      },
    });

    return resBidan;
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  // Auto-Delete: jika foto_profil baru diunggah dan berbeda dari foto lama, hapus berkas foto lama
  if (
    validated.foto_profil !== undefined &&
    existingBidan.foto_profil &&
    existingBidan.foto_profil !== validated.foto_profil
  ) {
    await deleteUploadedFile(existingBidan.foto_profil);
  }

  // 5. Revalidasi halaman terkait
  try {
    revalidatePath("/");
    revalidatePath("/bidan/user");
    revalidatePath("/bidan/user/profile");
    revalidatePath("/bidan/user/struktur-organisasi");
    revalidatePath("/bidan/user/rolling-tugas");
  } catch {
    // Fallback di non-request context
  }

  return withDerivedBidan(updatedBidan);
}
