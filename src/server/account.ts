import "server-only";

import prisma from "@/lib/prisma";
import bcrypt from "bcryptjs";
import {
  ubahSandiSchema,
  type UbahSandiInput,
  type AkunModulItem,
} from "@/lib/validations/account";

/**
 * Mengambil daftar informasi 4 akun modul canonical (§4.1, _Global/02.md §9).
 *
 * Sesuai Dokumen Spesifik §4.1 dan _Global/02.md §9.4, field password tersembunyi
 * dan tidak boleh diekspos/dikirimkan ke frontend.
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
 *
 * Alur:
 * 1. Validasi input menggunakan skema Zod ubahSandiSchema (termasuk kompleksitas sandi baru).
 * 2. Cek eksistensi akun pada tabel akun_modul.
 * 3. Validasi kesesuaian sandi lama via bcryptjs. Jika tidak cocok, tolak dan kembalikan pesan
 *    khusus "Sandi lama salah" (§4.4).
 * 4. Hash sandi baru menggunakan bcryptjs (12 salt rounds per _Global/01.md §5.2).
 * 5. Update password dan updated_at pada tabel akun_modul (§4.6, Global 02 §9.5).
 */
export async function ubahSandi(input: UbahSandiInput): Promise<UbahSandiResult> {
  // 1. Validasi skema Zod terpusat (§4.5, _Global/01.md §19.5)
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

  // 2. Cari record akun modul
  const account = await prisma.akun_modul.findUnique({
    where: { id: akunId },
  });

  if (!account) {
    return {
      success: false,
      error: "Akun modul tidak ditemukan.",
    };
  }

  // 3. Validasi Sandi Lama via bcryptjs (§4.4)
  const isOldPasswordMatch = await bcrypt.compare(sandiLama, account.password);
  if (!isOldPasswordMatch) {
    return {
      success: false,
      error: "Sandi lama salah",
      fieldErrors: {
        sandiLama: "Sandi lama salah",
      },
    };
  }

  // 4. Hash Sandi Baru menggunakan bcryptjs (_Global/01.md §5.2)
  const hashedPassword = await bcrypt.hash(sandiBaru, 12);

  // 5. Simpan pembaruan sandi & perbarui akun_modul.updated_at (§4.6, _Global/02.md §9.5)
  const updatedAccount = await prisma.akun_modul.update({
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
    success: true,
    data: updatedAccount,
  };
}
