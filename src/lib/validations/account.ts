import { z } from "zod";

/**
 * Spesifikasi Kompleksitas Kata Sandi Canonical (§4.5 Dokumen Spesifik, _Global/01.md §5.2, §19.5).
 * Digunakan secara identik dan deterministik pada validasi frontend (Zod) dan backend (Server Action/Bcryptjs).
 */
export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 100;

export interface PasswordCriterion {
  id: "length" | "uppercase" | "lowercase" | "number" | "symbol";
  label: string;
  test: (pwd: string) => boolean;
}

export const PASSWORD_COMPLEXITY_CRITERIA: readonly PasswordCriterion[] = [
  {
    id: "length",
    label: "Minimal 8 karakter",
    test: (pwd: string) => pwd.length >= PASSWORD_MIN_LENGTH && pwd.length <= PASSWORD_MAX_LENGTH,
  },
  {
    id: "uppercase",
    label: "Minimal 1 huruf besar (A-Z)",
    test: (pwd: string) => /[A-Z]/.test(pwd),
  },
  {
    id: "lowercase",
    label: "Minimal 1 huruf kecil (a-z)",
    test: (pwd: string) => /[a-z]/.test(pwd),
  },
  {
    id: "number",
    label: "Minimal 1 angka (0-9)",
    test: (pwd: string) => /[0-9]/.test(pwd),
  },
  {
    id: "symbol",
    label: "Minimal 1 simbol / karakter khusus",
    test: (pwd: string) => /[^A-Za-z0-9]/.test(pwd),
  },
] as const;

/**
 * Helper evaluasi status kriteria kompleksitas sandi untuk umpan balik visual interaktif.
 */
export function evaluatePasswordComplexity(password: string): {
  isValid: boolean;
  criteriaResults: { id: string; label: string; met: boolean }[];
} {
  const criteriaResults = PASSWORD_COMPLEXITY_CRITERIA.map((criterion) => ({
    id: criterion.id,
    label: criterion.label,
    met: criterion.test(password),
  }));

  const isValid = criteriaResults.every((c) => c.met);
  return { isValid, criteriaResults };
}

/**
 * Skema Zod untuk validasi Sandi Baru (§4.5).
 */
export const sandiBaruSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Sandi baru minimal ${PASSWORD_MIN_LENGTH} karakter.`)
  .max(PASSWORD_MAX_LENGTH, `Sandi baru maksimal ${PASSWORD_MAX_LENGTH} karakter.`)
  .regex(/[A-Z]/, "Sandi baru harus mengandung minimal 1 huruf besar.")
  .regex(/[a-z]/, "Sandi baru harus mengandung minimal 1 huruf kecil.")
  .regex(/[0-9]/, "Sandi baru harus mengandung minimal 1 angka.")
  .regex(/[^A-Za-z0-9]/, "Sandi baru harus mengandung minimal 1 simbol/karakter khusus.");

/**
 * Skema Zod Form Ubah Sandi (§4.3, §4.4, §4.5).
 */
export const ubahSandiSchema = z
  .object({
    akunId: z.number().int().positive("ID akun tidak valid."),
    sandiLama: z
      .string()
      .min(1, "Sandi lama wajib diisi.")
      .max(200, "Sandi lama maksimal 200 karakter."),
    sandiBaru: sandiBaruSchema,
    konfirmasiSandiBaru: z
      .string()
      .min(1, "Konfirmasi sandi baru wajib diisi.")
      .max(PASSWORD_MAX_LENGTH, `Konfirmasi sandi baru maksimal ${PASSWORD_MAX_LENGTH} karakter.`),
  })
  .refine((data) => data.sandiBaru === data.konfirmasiSandiBaru, {
    message: "Konfirmasi sandi baru harus sama persis dengan sandi baru.",
    path: ["konfirmasiSandiBaru"],
  });

export type UbahSandiInput = z.infer<typeof ubahSandiSchema>;

/**
 * Tipe Data Akun Modul yang ditampilkan pada Kartu Depan (§4.1).
 * Field password dikecualikan secara ketat agar tidak pernah dikirimkan ke client.
 */
export interface AkunModulItem {
  id: number;
  nama_modul: string;
  email_modul: string;
  updated_at: Date | string | null;
}
