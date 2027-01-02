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
import { kategori_aktivitas, jenis_ikon_status } from "@prisma/client";
import prisma from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { detectImageMagicBytes } from "@/lib/security";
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

/**
 * Representasi serializable data arsip riwayat bidan sebelumnya (hanya baca).
 * Tidak ada fitur edit maupun hapus untuk entitas ini.
 */
export interface RiwayatBidanItem {
  id: number;
  nik: string;
  nama_bidan: string;
  tanggal_lahir: string; // YYYY-MM-DD
  alamat: string;
  rt_rw: string;
  no_hp: string;
  email: string;
  foto_profil: string | null;
  tanggal_mulai: string | null; // YYYY-MM-DD atau null bila awal pencatatan sistem
  tanggal_selesai: string; // YYYY-MM-DD
  alasan_pergantian: string | null;
  diarsipkan_oleh_snapshot: string;
  diarsipkan_pada: string; // ISO string
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function toIsoDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function formatDmyFromIso(isoDate: string): string {
  const [y, m, d] = isoDate.split("-");
  if (!y || !m || !d) return isoDate;
  return `${d}/${m}/${y}`;
}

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

function serializeRiwayatBidan(row: {
  id: number;
  nik: string;
  nama_bidan: string;
  tanggal_lahir: Date;
  alamat: string;
  rt_rw: string;
  no_hp: string;
  email: string;
  foto_profil: string | null;
  tanggal_mulai: Date | null;
  tanggal_selesai: Date;
  alasan_pergantian: string | null;
  diarsipkan_oleh_snapshot: string;
  diarsipkan_pada: Date;
}): RiwayatBidanItem {
  return {
    id: row.id,
    nik: row.nik,
    nama_bidan: row.nama_bidan,
    tanggal_lahir: toIsoDateOnly(row.tanggal_lahir),
    alamat: row.alamat,
    rt_rw: row.rt_rw,
    no_hp: row.no_hp,
    email: row.email,
    foto_profil: row.foto_profil,
    tanggal_mulai: row.tanggal_mulai ? toIsoDateOnly(row.tanggal_mulai) : null,
    tanggal_selesai: toIsoDateOnly(row.tanggal_selesai),
    alasan_pergantian: row.alasan_pergantian,
    diarsipkan_oleh_snapshot: row.diarsipkan_oleh_snapshot,
    diarsipkan_pada: row.diarsipkan_pada.toISOString(),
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

/**
 * Mengambil daftar riwayat bidan sebelumnya dari tabel arsip `riwayat_bidan`
 * berurutan dari arsip terbaru ke terlama (read-only / hanya baca).
 */
export async function getRiwayatBidan(): Promise<RiwayatBidanItem[]> {
  const rows = await prisma.riwayat_bidan.findMany({
    orderBy: [
      { tanggal_selesai: "desc" },
      { diarsipkan_pada: "desc" },
      { id: "desc" },
    ],
  });

  return rows.map(serializeRiwayatBidan);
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

  if (!detectImageMagicBytes(buffer)) {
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
  const normalizedEmail =
    validated.email !== undefined ? validated.email.trim().toLowerCase() : undefined;

  let previousFotoProfil: string | null = null;

  // Atomic Transaction: cek keunikan NIK/email (insensitive) & sinkronisasi bidan <-> akun_modul
  const updatedBidan = await prisma.$transaction(async (tx) => {
    const lockedRows = await tx.$queryRaw<Array<{ id: number }>>`
      SELECT "id" FROM "bidan" ORDER BY "id" ASC LIMIT 1 FOR UPDATE
    `;
    const lockedId = lockedRows[0]?.id;
    const existingBidan = lockedId
      ? await tx.bidan.findUnique({ where: { id: lockedId } })
      : null;

    if (!existingBidan) {
      throw new Error("Data profil Bidan tidak ditemukan.");
    }
    previousFotoProfil = existingBidan.foto_profil;

    if (validated.rt_rw !== undefined) {
      await assertRtRwSelectable(validated.rt_rw, {
        allowExisting: existingBidan.rt_rw,
        db: tx,
      });
    }

    // 1. Validasi keunikan NIK jika NIK diubah (§8.2)
    if (validated.nik && validated.nik !== existingBidan.nik) {
      const conflictingNik = await tx.bidan.findFirst({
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

    // 2. Validasi ketersediaan email (case-insensitive) jika email diubah (§5.5, Global 02 §9.3)
    if (
      normalizedEmail &&
      normalizedEmail !== existingBidan.email.trim().toLowerCase()
    ) {
      const conflictingAccount = await tx.akun_modul.findFirst({
        where: {
          email_modul: { equals: normalizedEmail, mode: "insensitive" },
          nama_modul: { not: "Bidan" },
        },
        select: { id: true, nama_modul: true },
      });

      if (conflictingAccount) {
        throw new Error("Email sudah digunakan oleh akun modul lain.");
      }

      const conflictingBidan = await tx.bidan.findFirst({
        where: {
          email: { equals: normalizedEmail, mode: "insensitive" },
          id: { not: existingBidan.id },
        },
        select: { id: true },
      });

      if (conflictingBidan) {
        throw new Error("Email sudah terdaftar.");
      }
    }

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
    if (normalizedEmail !== undefined) {
      dataToUpdate.email = normalizedEmail;
    }
    if (validated.foto_profil !== undefined) {
      dataToUpdate.foto_profil = validated.foto_profil;
    }

    const resBidan = await tx.bidan.update({
      where: { id: existingBidan.id },
      data: dataToUpdate,
    });

    // Sinkronisasi eksplisit dua arah ke akun_modul (nama_modul = 'Bidan')
    if (
      normalizedEmail &&
      normalizedEmail !== existingBidan.email.trim().toLowerCase()
    ) {
      await tx.akun_modul.updateMany({
        where: {
          nama_modul: "Bidan",
          email_modul: { not: normalizedEmail }, // Anti-rekursi guard
        },
        data: {
          email_modul: normalizedEmail,
        },
      });
    }

    // Sinkronisasi otomatis dengan anggota bertanda is_bidan = TRUE pada struktur_organisasi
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

  // Auto-Delete: jika foto_profil diperbarui dan berbeda dari foto lama,
  // hapus berkas fisik lama HANYA bila tidak direferensikan di arsip riwayat_bidan.
  if (
    validated.foto_profil !== undefined &&
    previousFotoProfil &&
    previousFotoProfil !== validated.foto_profil
  ) {
    const referencedInArchive = await prisma.riwayat_bidan.findFirst({
      where: { foto_profil: previousFotoProfil },
      select: { id: true },
    });
    if (!referencedInArchive) {
      await deleteUploadedFile(previousFotoProfil);
    }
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
 * Melakukan serah terima jabatan / pergantian personil Bidan baru dengan
 * pengarsipan otomatis bidan sebelumnya ke tabel `riwayat_bidan`.
 *
 * Alur atomik (satu transaksi `prisma.$transaction`):
 * 1. Validasi skema Zod terpusat `gantiBidanSchema`.
 * 2. Kunci baris canonical `bidan` dan `akun_modul` (`FOR UPDATE`) untuk mencegah race condition / arsip ganda.
 * 3. Validasi ketat `rt_rw` terhadap wilayah aktif (tanpa `allowExisting`).
 * 4. Verifikasi `password_konfirmasi` terhadap hash `akun_modul.password` Bidan via `bcryptjs`.
 * 5. Tolak identitas identik (NIK + nama sama) dan arahkan ke Edit Profil.
 * 6. Validasi keunikan NIK & email terhadap record aktif/akun modul lain (arsip lama boleh kembali bertugas).
 * 7. Tentukan `tanggal_mulai` dari arsip terbaru sebelumnya (null jika arsip pertama) dan validasi `tanggal_selesai >= tanggal_mulai`.
 * 8. Insert salinan lengkap bidan lama ke `riwayat_bidan` tanpa menghapus foto lama.
 * 9. Update `bidan` aktif (bila tidak ada foto baru, `foto_profil` wajib `null` — dilarang mewarisi foto lama).
 * 10. Sinkronkan `akun_modul` (email baru, opsional sandi baru bcrypt 12 rounds, opsional cabut `push_subscription` lama).
 * 11. Sinkronkan `struktur_organisasi` bertanda `is_bidan = true`.
 * 12. Catat audit trail `log_aktivitas` kategori `SISTEM`.
 * 13. Revalidasi seluruh path terdampak.
 */
export async function gantiBidanProfile(
  payload: GantiBidanInput,
): Promise<BidanWithDerived> {
  const validated = gantiBidanSchema.parse(payload);
  const normalizedNewEmail = validated.email.trim().toLowerCase();

  const updatedBidan = await prisma.$transaction(
    async (tx) => {
      // 1. Kunci baris canonical bidan untuk mencegah race condition / arsip ganda
      const lockedBidanRows = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "bidan" ORDER BY "id" ASC LIMIT 1 FOR UPDATE
      `;
      const lockedBidanId = lockedBidanRows[0]?.id;
      if (!lockedBidanId) {
        throw new Error("Data profil Bidan tidak ditemukan.");
      }

      const existingBidan = await tx.bidan.findUnique({
        where: { id: lockedBidanId },
      });
      if (!existingBidan) {
        throw new Error("Data profil Bidan tidak ditemukan.");
      }

      // 2. Validasi ketat RT/RW terhadap wilayah aktif (jangan pakai allowExisting)
      await assertRtRwSelectable(validated.rt_rw, { db: tx });

      // 3. Kunci dan verifikasi kata sandi akun Bidan saat ini
      const lockedAkunRows = await tx.$queryRaw<Array<{ id: number }>>`
        SELECT "id" FROM "akun_modul" WHERE "nama_modul" = 'Bidan' LIMIT 1 FOR UPDATE
      `;
      const akunBidanId = lockedAkunRows[0]?.id;
      if (!akunBidanId) {
        throw new Error("Akun modul Bidan tidak ditemukan.");
      }

      const akunBidan = await tx.akun_modul.findUnique({
        where: { id: akunBidanId },
      });
      if (!akunBidan) {
        throw new Error("Akun modul Bidan tidak ditemukan.");
      }

      const isPasswordMatch = await bcrypt.compare(
        validated.password_konfirmasi,
        akunBidan.password,
      );
      if (!isPasswordMatch) {
        throw new Error(
          "Kata sandi akun salah. Otorisasi serah terima jabatan ditolak.",
        );
      }

      // 4. Cegah arsip duplikat akibat salah tombol (arahkan ke Edit Profil)
      if (
        validated.nik === existingBidan.nik &&
        validated.nama_bidan.trim().toLowerCase() ===
          existingBidan.nama_bidan.trim().toLowerCase()
      ) {
        throw new Error(
          "Data NIK dan nama bidan baru sama dengan bidan aktif saat ini. Gunakan tombol Edit Profil untuk memperbarui atau mengoreksi data bidan aktif.",
        );
      }

      // 5. Validasi keunikan NIK baru terhadap record bidan lain
      // (Bidan yang sebelumnya pernah diarsipkan di riwayat_bidan tetap diperbolehkan kembali bertugas)
      if (validated.nik !== existingBidan.nik) {
        const conflictingNik = await tx.bidan.findFirst({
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

      // 6. Validasi ketersediaan email baru (case-insensitive) terhadap akun modul lain & bidan lain
      if (normalizedNewEmail !== existingBidan.email.toLowerCase()) {
        const conflictingAccount = await tx.akun_modul.findFirst({
          where: {
            email_modul: { equals: normalizedNewEmail, mode: "insensitive" },
            nama_modul: { not: "Bidan" },
          },
          select: { id: true },
        });
        if (conflictingAccount) {
          throw new Error("Email sudah digunakan oleh akun modul lain.");
        }

        const conflictingBidan = await tx.bidan.findFirst({
          where: {
            email: { equals: normalizedNewEmail, mode: "insensitive" },
            id: { not: existingBidan.id },
          },
          select: { id: true },
        });
        if (conflictingBidan) {
          throw new Error("Email sudah terdaftar.");
        }
      }

      // 7. Tentukan tanggal_mulai dari arsip terbaru sebelumnya (null jika belum pernah ada arsip)
      const latestArchive = await tx.riwayat_bidan.findFirst({
        orderBy: [
          { tanggal_selesai: "desc" },
          { diarsipkan_pada: "desc" },
          { id: "desc" },
        ],
        select: { tanggal_selesai: true },
      });

      const tanggalMulai = latestArchive ? latestArchive.tanggal_selesai : null;
      if (tanggalMulai) {
        const latestEndStr = toIsoDateOnly(tanggalMulai);
        if (validated.tanggal_selesai < latestEndStr) {
          throw new Error(
            `Tanggal serah terima (${formatDmyFromIso(validated.tanggal_selesai)}) tidak boleh lebih awal dari tanggal mulai tugas bidan aktif (${formatDmyFromIso(latestEndStr)}).`,
          );
        }
      }

      // 8. Arsipkan salinan lengkap bidan aktif saat ini (foto lama dipertahankan utuh)
      await tx.riwayat_bidan.create({
        data: {
          nik: existingBidan.nik,
          nama_bidan: existingBidan.nama_bidan,
          tanggal_lahir: existingBidan.tanggal_lahir,
          alamat: existingBidan.alamat,
          rt_rw: existingBidan.rt_rw,
          no_hp: existingBidan.no_hp,
          email: existingBidan.email,
          foto_profil: existingBidan.foto_profil,
          tanggal_mulai: tanggalMulai,
          tanggal_selesai: new Date(`${validated.tanggal_selesai}T00:00:00.000Z`),
          alasan_pergantian: validated.alasan_pergantian ?? null,
          diarsipkan_oleh_snapshot: existingBidan.nama_bidan,
        },
      });

      // 9. Tentukan foto bidan baru: dilarang mewarisi foto lama
      const candidateFoto =
        validated.foto_profil && validated.foto_profil.trim().length > 0
          ? validated.foto_profil.trim()
          : null;
      const newFotoProfil =
        candidateFoto && candidateFoto === existingBidan.foto_profil
          ? null
          : candidateFoto;

      // 10. Perbarui record canonical bidan dengan identitas bidan baru
      const resBidan = await tx.bidan.update({
        where: { id: existingBidan.id },
        data: {
          nik: validated.nik,
          nama_bidan: validated.nama_bidan,
          tanggal_lahir: new Date(`${validated.tanggal_lahir}T00:00:00.000Z`),
          alamat: validated.alamat,
          rt_rw: validated.rt_rw,
          no_hp: validated.no_hp,
          email: normalizedNewEmail,
          foto_profil: newFotoProfil,
        },
      });

      // 11. Sinkronkan email login & opsional ganti kata sandi akun modul Bidan
      const newPasswordHash =
        validated.ganti_password_baru && validated.password_baru
          ? await bcrypt.hash(validated.password_baru, 12)
          : null;

      const akunUpdateData: {
        email_modul?: string;
        password?: string;
        updated_at?: Date;
      } = {};

      if (akunBidan.email_modul !== normalizedNewEmail) {
        akunUpdateData.email_modul = normalizedNewEmail;
        // Serah terima ke email baru selalu mencabut JWT lama
        akunUpdateData.updated_at = new Date();
      }
      if (newPasswordHash) {
        akunUpdateData.password = newPasswordHash;
        akunUpdateData.updated_at = new Date();
      }
      if (Object.keys(akunUpdateData).length > 0) {
        await tx.akun_modul.update({
          where: { id: akunBidan.id },
          data: akunUpdateData,
        });
      }

      // 12. Opsional: cabut seluruh langganan Web Push pada perangkat bidan lama
      let pushRevokedCount = 0;
      if (validated.cabut_push_lama !== false) {
        const deletedPush = await tx.push_subscription.deleteMany({
          where: { akun_modul_id: akunBidan.id },
        });
        pushRevokedCount = deletedPush.count;
      }

      // 13. Sinkronkan data bidan baru ke struktur_organisasi (is_bidan = true)
      await tx.struktur_organisasi.updateMany({
        where: { is_bidan: true },
        data: {
          nama_anggota: validated.nama_bidan,
          foto_profil: newFotoProfil,
          no_hp: validated.no_hp,
          nik: validated.nik,
        },
      });

      // 14. Catat audit trail log_aktivitas (kategori SISTEM, tanpa data sensitif NIK/sandi)
      const catatanParts = [
        `Pergantian Bidan / serah terima jabatan per ${formatDmyFromIso(validated.tanggal_selesai)}: "${existingBidan.nama_bidan}" diarsipkan dan digantikan oleh "${validated.nama_bidan}".`,
      ];
      if (validated.alasan_pergantian) {
        catatanParts.push(`Catatan: ${validated.alasan_pergantian}.`);
      }
      if (newPasswordHash) {
        catatanParts.push("Kata sandi akun modul Bidan ikut diperbarui.");
      }
      if (validated.cabut_push_lama !== false) {
        catatanParts.push(
          `Notifikasi push perangkat lama dicabut (${pushRevokedCount} perangkat).`,
        );
      }

      await tx.log_aktivitas.create({
        data: {
          kategori_aktivitas: kategori_aktivitas.SISTEM,
          jenis_ikon_status: jenis_ikon_status.WARNING,
          nama_aktor_snapshot: existingBidan.nama_bidan,
          jabatan_aktor_snapshot: "Bidan",
          deskripsi_aktivitas: catatanParts.join(" "),
        },
      });

      return resBidan;
    },
    {
      maxWait: 15000,
      timeout: 30000,
    },
  );

  // Penting: JANGAN menghapus existingBidan.foto_profil agar foto pada arsip riwayat_bidan tetap utuh.

  // Revalidasi seluruh halaman terdampak
  try {
    revalidatePath("/");
    revalidatePath("/bidan/user");
    revalidatePath("/bidan/user/profile");
    revalidatePath("/bidan/user/account");
    revalidatePath("/bidan/user/struktur-organisasi");
    revalidatePath("/bidan/user/rolling-tugas");
    revalidatePath("/bidan/user/log-aktivitas");
  } catch {
    // Fallback di non-request context
  }

  return withDerivedBidan(updatedBidan);
}
