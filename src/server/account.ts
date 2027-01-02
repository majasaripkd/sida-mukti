import "server-only";

import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { recordLogAktivitas } from "@/server/log-aktivitas";
import {
  ubahSandiSchema,
  type UbahSandiInput,
  type AkunModulItem,
} from "@/lib/validations/account";

/**
 * Mengambil daftar informasi 4 akun modul canonical (§4.1, _Global/02.md §9).
 * Field password tersembunyi dan tidak pernah dikirimkan ke frontend.
 */
export async function listAkunModul(): Promise<AkunModulItem[]> {
  const accounts = await prisma.akun_modul.findMany({
    select: {
      id: true,
      nama_modul: true,
      email_modul: true,
      updated_at: true,
    },
    orderBy: {
      id: "asc",
    },
  });

  return accounts;
}

export interface UbahSandiResult {
  success: boolean;
  data?: AkunModulItem;
  error?: string;
  fieldErrors?: Record<string, string>;
}

/**
 * Memperbarui kata sandi akun modul canonical (§4.4, §4.5, §4.6).
 * - Menolak sandiBaru === sandiLama.
 * - Menggunakan transaksi DB atomik & bcryptjs 12 salt rounds.
 * - Memperbarui akun_modul.updated_at sehingga JWT lama otomatis dicabut.
 * - Mencatat audit trail tanpa pernah menyertakan isi sandi.
 */
export async function ubahSandi(
  input: UbahSandiInput,
  actorName?: string,
): Promise<UbahSandiResult> {
  const validation = ubahSandiSchema.safeParse(input);
  if (!validation.success) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of validation.error.issues) {
      const field = issue.path[0] ? String(issue.path[0]) : "general";
      if (!fieldErrors[field]) {
        fieldErrors[field] = issue.message;
      }
    }
    return {
      success: false,
      error: validation.error.issues[0]?.message || "Validasi gagal.",
      fieldErrors,
    };
  }

  const { akunId, sandiLama, sandiBaru } = validation.data;

  if (sandiBaru === sandiLama) {
    return {
      success: false,
      error: "Sandi baru tidak boleh sama dengan sandi lama.",
      fieldErrors: {
        sandiBaru: "Sandi baru tidak boleh sama dengan sandi lama.",
      },
    };
  }

  const txResult = await prisma.$transaction(async (tx) => {
    const account = await tx.akun_modul.findUnique({
      where: { id: akunId },
    });

    if (!account) {
      return {
        ok: false as const,
        error: "Akun modul tidak ditemukan.",
      };
    }

    const isOldPasswordMatch = await bcrypt.compare(sandiLama, account.password);
    if (!isOldPasswordMatch) {
      return {
        ok: false as const,
        error: "Sandi lama salah",
        fieldErrors: {
          sandiLama: "Sandi lama salah",
        },
      };
    }

    const hashedPassword = await bcrypt.hash(sandiBaru, 12);

    const updatedAccount = await tx.akun_modul.update({
      where: { id: akunId },
      data: {
        password: hashedPassword,
        updated_at: new Date(),
      },
      select: {
        id: true,
        nama_modul: true,
        email_modul: true,
        updated_at: true,
      },
    });

    return {
      ok: true as const,
      data: updatedAccount,
    };
  });

  if (!txResult.ok) {
    return {
      success: false,
      error: txResult.error,
      ...(txResult.fieldErrors ? { fieldErrors: txResult.fieldErrors } : {}),
    };
  }

  await recordLogAktivitas({
    kategori_aktivitas: "Sistem",
    jenis_ikon_status: "Warning",
    nama_aktor_snapshot: actorName || "Bidan",
    jabatan_aktor_snapshot: "Bidan",
    deskripsi_aktivitas: `Kata sandi akun modul "${txResult.data.nama_modul}" berhasil diperbarui (sesi lama dicabut otomatis).`,
  }).catch((err) => {
    console.warn("[ubahSandi] Gagal mencatat log aktivitas:", err);
  });

  return {
    success: true,
    data: txResult.data,
  };
}
