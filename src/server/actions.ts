"use server";

import "server-only";

import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { signIn, signOut, authModuleStorage } from "@/lib/auth";
import { getDestinationForModule, isModuleName, type ModuleName } from "@/lib/auth.config";
import prisma from "@/lib/prisma";
import { checkRateLimit, getClientRateLimitKey } from "@/lib/rate-limit";
import {
  detectImageMagicBytes,
  isSafeInternalCallbackUrl,
  normalizeEmail,
  parseStrictPositiveInt,
  sanitizeClientErrorMessage,
} from "@/lib/security";
import { verifyActiveSession } from "@/server/auth-guard";
import { loginCredentialsSchema } from "@/lib/validations/schema";
import { ubahSandiSchema } from "@/lib/validations/account";

import { ubahSandi, listAkunModul, type UbahSandiResult } from "@/server/account";
import type { AkunModulItem } from "@/lib/validations/account";
import {
  getQueueScreeningContext,
  getActiveDeskQueue,
  allocateQueueReceipt,
  confirmQueueReceipt,
  previewQueueReceipt,
  registerAndConfirmQueueReceipt,
  recallOperationalQueue,
  type QueueScreeningContext,
  type QueueReceiptAllocation,
  type ConfirmedQueueRegistration,
} from "@/server/queue";
import {
  getLogAktivitasPaginated,
  recordLogAktivitas,
  type GetLogAktivitasFilter,
  type PaginatedLogResult,
} from "@/server/log-aktivitas";
import {
  AturanStatusUsiaCrossFormConfirmationError,
  AturanStatusUsiaLockedError,
  AturanStatusUsiaValidationError,
  simpanAturanStatusUsia,
  type SaveAturanStatusUsiaResult,
} from "@/server/status-usia";
import {
  hydrateAturanFromInput,
  updateStatusUsiaSchema,
} from "@/lib/validations/status-usia";
import {
  clearPetugasAktifCookie,
  PetugasAktifRequiredError,
  requirePetugasAktifForWrite,
  resolveNamaBidanAktif,
} from "@/server/petugas-aktif";
import { deleteUploadedFile } from "@/server/upload-cleanup";

type MejaKluster = "KLUSTER_2" | "KLUSTER_3";

export type KodeNotifikasiReferensiAntrean =
  | "akses-form-ditolak"
  | "antrean-tidak-aktif"
  | "referensi-tidak-valid"
  | "referensi-tidak-tersedia"
  | "sasaran-tidak-memenuhi-syarat"
  | "gangguan-sementara";

const PESAN_ERROR_ANTREAN_TIDAK_AKTIF =
  "Form skrining hanya dapat dibuka untuk antrean yang telah Dipanggil.";

const PESAN_ERROR_SASARAN_TIDAK_MEMENUHI_SYARAT =
  "Sasaran tidak memenuhi syarat (eligibility) atau otoritas meja untuk skrining ini.";

const PESAN_ERROR_REFERENSI_TIDAK_VALID = new Set([
  "Referensi antrean tidak valid untuk meja pelayanan ini.",
  "Data warga untuk antrean ini tidak tersedia.",
]);

function isNextRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as Record<string, unknown>).digest === "string" &&
    ((error as Record<string, unknown>).digest as string).startsWith("NEXT_REDIRECT")
  );
}

/**
 * Memetakan error saat membuka form skrining ke kode notifikasi dashboard
 * agar masalah status antrean, perubahan kelayakan sasaran, referensi tidak
 * valid, dan gangguan koneksi/server sementara tidak disamaratakan.
 */
function klasifikasiErrorPembukaanForm(error: unknown): KodeNotifikasiReferensiAntrean {
  if (error instanceof Error) {
    if (error.message === PESAN_ERROR_ANTREAN_TIDAK_AKTIF) {
      return "antrean-tidak-aktif";
    }
    if (error.message === PESAN_ERROR_SASARAN_TIDAK_MEMENUHI_SYARAT) {
      return "sasaran-tidak-memenuhi-syarat";
    }
    if (PESAN_ERROR_REFERENSI_TIDAK_VALID.has(error.message)) {
      return "referensi-tidak-valid";
    }
  }

  return "gangguan-sementara";
}

function dashboardUntuk(meja: MejaKluster): string {
  return meja === "KLUSTER_2"
    ? "/meja-kluster-2/dashboard"
    : "/meja-kluster-3/dashboard";
}

function redirectReferensiTidakValid(
  meja: MejaKluster,
  kode: KodeNotifikasiReferensiAntrean,
): never {
  redirect(`${dashboardUntuk(meja)}?notifikasi=${kode}`);
}

/**
 * Validates the queue reference from `?antrean=ID` before any screening form
 * is rendered. Failed validation remains on the server so a manipulated URL
 * cannot expose a closed or unrelated medical record.
 *
 * Fallback cerdas: jika tidak ada query param `?antrean`, sistem memeriksa
 * apakah ada antrean aktif (DIPANGGIL / SEDANG_DIPERIKSA) hari ini di meja
 * tersebut. Jika ada, form akan diarahkan ke antrean aktif tanpa penolakan.
 * Jika tidak ada, baru redirect ke dashboard dengan notifikasi.
 */
export async function validasiReferensiAntreanUntukForm(
  meja: MejaKluster,
  antreanId: string | undefined,
): Promise<QueueScreeningContext> {
  let userModule: string | undefined;
  try {
    const activeSession = await verifyActiveSession();
    userModule = activeSession?.module;
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }
    console.error("[validasiReferensiAntreanUntukForm] Gagal memverifikasi sesi meja:", {
      meja,
      antreanId: antreanId ?? null,
      error,
    });
    redirectReferensiTidakValid(meja, "gangguan-sementara");
  }

  const modulYangDiizinkan = meja === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
  if (userModule !== modulYangDiizinkan) {
    redirectReferensiTidakValid(meja, "akses-form-ditolak");
  }

  let resolvedAntreanId = antreanId;

  if (!resolvedAntreanId) {
    // Cari antrean aktif hari ini di meja ini (DIPANGGIL / SEDANG_DIPERIKSA)
    let activeQueue: { id: string } | null = null;
    try {
      activeQueue = await getActiveDeskQueue(meja);
    } catch (error) {
      if (isNextRedirectError(error)) {
        throw error;
      }
      console.error("[validasiReferensiAntreanUntukForm] Gagal mengambil antrean aktif meja:", {
        meja,
        error,
      });
      redirectReferensiTidakValid(meja, "gangguan-sementara");
    }

    if (activeQueue) {
      resolvedAntreanId = activeQueue.id;
    } else {
      redirectReferensiTidakValid(meja, "referensi-tidak-tersedia");
    }
  }

  try {
    return await getQueueScreeningContext(resolvedAntreanId, meja);
  } catch (error) {
    if (isNextRedirectError(error)) {
      throw error;
    }

    const kodeNotifikasi = klasifikasiErrorPembukaanForm(error);
    if (kodeNotifikasi === "gangguan-sementara") {
      console.error("[validasiReferensiAntreanUntukForm] Gangguan sementara saat memuat form skrining:", {
        meja,
        antreanId: resolvedAntreanId,
        error,
      });
    }

    redirectReferensiTidakValid(meja, kodeNotifikasi);
  }
}

export type LoginActionResult = {
  success: boolean;
  error?: string;
  redirectTo?: string;
};

/**
 * Server Action Autentikasi Form Login Publik (§1.1, §8.1, §8.2, §11, §12, §15).
 * - Melakukan validasi Zod terpusat.
 * - Mengandalkan satu pintu autentikasi resmi sistem (signIn / authorize) tanpa verifikasi ganda.
 * - Menentukan modul tujuan secara otomatis tanpa pemilihan manual.
 * - Menerbitkan sesi Auth.js JWT.
 * - Menghasilkan pesan error non-sensitif jika kredensial tidak cocok.
 */
export async function loginAction(
  rawInput: unknown,
  callbackUrl?: string | null,
): Promise<LoginActionResult> {
  const parsed = loginCredentialsSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: "Email atau password yang Anda masukkan salah. Silakan periksa kembali.",
    };
  }

  const { email_modul, password } = parsed.data;
  const normalizedEmail = normalizeEmail(email_modul);

  const reqHeaders = await headers().catch(() => null);
  const clientKey = getClientRateLimitKey(reqHeaders);
  const ipRl = checkRateLimit(clientKey, {
    namespace: "login-action-ip",
    limit: 20,
    windowMs: 15 * 60 * 1000,
  });
  const accountRl = checkRateLimit(`${clientKey}:${normalizedEmail}`, {
    namespace: "login-action-account",
    limit: 10,
    windowMs: 15 * 60 * 1000,
  });
  if (!ipRl.allowed || !accountRl.allowed) {
    return {
      success: false,
      error: "Terlalu banyak percobaan masuk. Silakan tunggu beberapa menit lalu coba kembali.",
    };
  }

  // Eksekusi autentikasi terpusat pada satu pintu (signIn / authorize) tanpa pemanggilan database/bcrypt ganda
  try {
    const store: { account?: { nama_modul: ModuleName; email_modul: string } } = {};

    await authModuleStorage.run(store, async () => {
      await signIn("credentials", {
        email_modul: normalizedEmail,
        password,
        redirect: false,
      });
    });

    const account = store.account;
    if (!account || !isModuleName(account.nama_modul)) {
      return {
        success: false,
        error: "Email atau password yang Anda masukkan salah. Silakan periksa kembali.",
      };
    }

    // 2. Tentukan modul tujuan canonical (§12.1, §12.3, §15)
    const defaultDestination = getDestinationForModule(account.nama_modul);
    let targetRedirect = defaultDestination;

    const expectedPrefix = defaultDestination.replace("/dashboard", "");
    const safeCallback = isSafeInternalCallbackUrl(callbackUrl, expectedPrefix);
    if (safeCallback) {
      targetRedirect = safeCallback;
    }

    // §6.3 Log Login Kader / Modul
    const namaAktorLogin =
      account.nama_modul === "Bidan"
        ? await resolveNamaBidanAktif("Bidan Desa").catch((err) => {
            console.error("[loginAction] Gagal membaca nama Bidan aktif:", err);
            return "Bidan Desa";
          })
        : `Akun ${account.nama_modul}`;

    await recordLogAktivitas({
      kategori_aktivitas: "Autentikasi",
      jenis_ikon_status: "Info",
      nama_aktor_snapshot: namaAktorLogin,
      jabatan_aktor_snapshot: account.nama_modul,
      deskripsi_aktivitas: `Login ke sistem modul ${account.nama_modul}`,
    });

    return {
      success: true,
      redirectTo: targetRedirect,
    };
  } catch (error) {
    if (error instanceof AuthError) {
      return {
        success: false,
        error: "Email atau password yang Anda masukkan salah. Silakan periksa kembali.",
      };
    }

    if (
      typeof error === "object" &&
      error !== null &&
      "digest" in error &&
      typeof (error as Record<string, unknown>).digest === "string" &&
      ((error as Record<string, unknown>).digest as string).startsWith("NEXT_REDIRECT")
    ) {
      return {
        success: true,
      };
    }

    return {
      success: false,
      error: "Email atau password yang Anda masukkan salah. Silakan periksa kembali.",
    };
  }
}

/**
 * Server Action Logout — mengakhiri sesi Auth.js JWT dan redirect ke / (landing page).
 * Dipanggil dari Top Header pada seluruh modul operasional.
 */
export async function logoutAction(): Promise<void> {
  await clearPetugasAktifCookie();
  await signOut({ redirectTo: "/" });
}

// ─── Master Warga Server Actions (§20.1, _Global/01.md) ─────────────────────────

import {
  createWarga,
  updateWarga,
  updateStatusMedis,
  updateStatusKeaktifan,
  checkNikUniqueness,
  parseAndValidateImportExcel,
  executeImportWarga,
  type WargaWithDerived,
} from "@/server/warga";
import {
  createWargaSchema,
  createWargaMejaPendaftaranSchema,
  updateWargaSchema,
  updateStatusMedisSchema,
  updateStatusKeaktifanSchema,
  allocateQueueReceiptSchema,
  confirmQueueReceiptSchema,
  panggilUlangAntreanSchema,
  MAX_IMPORT_FILE_SIZE_BYTES,
  type ImportWargaRowInput,
  type ImportWargaValidationResult,
} from "@/lib/validations/schema";

export type WargaActionResult = {
  success: boolean;
  data?: WargaWithDerived;
  error?: string;
};

/**
 * Server Action Tambah Warga Baru (§10, §14, §15, §16, §18, §20).
 * Menggunakan skema Zod terpusat dan validasi keunikan NIK ("NIK sudah terdaftar.").
 */
export async function createWargaAction(
  rawInput: unknown,
): Promise<WargaActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan" && session.module !== "Meja Pendaftaran") {
    return {
      success: false,
      error: "Akses ditolak: Anda tidak memiliki izin untuk menambah data warga.",
    };
  }

  const parsed = createWargaSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Data input warga tidak valid.",
    };
  }

  try {
    const created = await createWarga(parsed.data);
    return {
      success: true,
      data: created,
    };
  } catch (error) {
    if (error instanceof Error) {
      return {
        success: false,
        error: error.message,
      };
    }
    return {
      success: false,
      error: "Gagal menambahkan data warga.",
    };
  }
}

/**
 * Server Action Tambah Warga Baru dari Meja Pendaftaran (_Spesifik/Pendaftaran_Pendaftaran.md §4, §5).
 * - Validasi Zod terpusat createWargaMejaPendaftaranSchema
 * - Keunikan NIK ("NIK sudah terdaftar.")
 * - Notifikasi persisten Bidan: “Meja pendaftaran telah menambahkan warga baru bernama [Nama]” (§5.1)
 * - NIK Sementara untuk bayi tanpa NIK (§4.3)
 */
export async function createWargaMejaPendaftaranAction(
  rawInput: unknown,
): Promise<WargaActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Meja Pendaftaran" && session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Anda tidak memiliki izin untuk menambah data warga.",
    };
  }

  const parsed = createWargaMejaPendaftaranSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Data input warga tidak valid.",
    };
  }

  try {
    const created = await createWarga({
      ...parsed.data,
      sumber: "MEJA_PENDAFTARAN",
    });
    return {
      success: true,
      data: created,
    };
  } catch (error) {
    if (error instanceof Error) {
      return {
        success: false,
        error: error.message,
      };
    }
    return {
      success: false,
      error: "Gagal menambahkan data warga.",
    };
  }
}

/**
 * Server Action Edit Data Warga (§8, §14, §15, §16, §18, §20).
 * Memvalidasi keunikan NIK baru dengan mengecualikan ID record warga itu sendiri (§14.3).
 */
export async function updateWargaAction(
  id: number,
  rawInput: unknown,
): Promise<WargaActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan" && session.module !== "Meja Pendaftaran") {
    return {
      success: false,
      error: "Akses ditolak: Anda tidak memiliki izin untuk memperbarui data warga.",
    };
  }

  const parsed = updateWargaSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Data pembaruan warga tidak valid.",
    };
  }

  try {
    const updated = await updateWarga(id, parsed.data);
    if (parsed.data.tanggal_lahir) {
      const namaAktor =
        session.module === "Bidan"
          ? await resolveNamaBidanAktif(session.name)
          : "Petugas Modul";
      await recordLogAktivitas({
        kategori_aktivitas: "Data Warga",
        jenis_ikon_status: "Info",
        nama_aktor_snapshot: namaAktor,
        jabatan_aktor_snapshot: session.module,
        deskripsi_aktivitas: `Pembaruan tanggal lahir warga ${updated.nama} memicu penyesuaian Status Usia`,
      });
    }
    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    console.error("[updateWargaAction] Error:", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(
        error,
        "Gagal memperbarui data warga.",
        ["NIK sudah terdaftar."],
      ),
    };
  }
}

/**
 * Server Action Update Status Keaktifan Warga (§1.18, §1.19, §8.2).
 * Digunakan saat Bidan mengubah status keaktifan warga (misal Meninggal/Pindah -> Aktif).
 */
export async function updateStatusKeaktifanAction(
  id: number,
  rawInput: unknown,
): Promise<WargaActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengubah status keaktifan warga.",
    };
  }

  const parsed = updateStatusKeaktifanSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Data status keaktifan tidak valid.",
    };
  }

  try {
    const updated = await updateStatusKeaktifan(id, parsed.data);
    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    if (error instanceof Error) {
      return {
        success: false,
        error: error.message,
      };
    }
    return {
      success: false,
      error: "Gagal memperbarui status keaktifan warga.",
    };
  }
}

/**
 * Server Action Update Status Medis Warga (_Spesifik/Pendaftaran_Pendaftaran.md §1, §8, _Global/01.md §20.1).
 * Digunakan untuk memperbarui status medis warga perempuan yang memenuhi eligibility.
 */
export async function updateStatusMedisAction(
  id: number,
  rawInput: unknown,
): Promise<WargaActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Meja Pendaftaran" && session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Anda tidak memiliki izin untuk memperbarui status medis warga.",
    };
  }

  const parsed = updateStatusMedisSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Data status medis tidak valid.",
    };
  }

  try {
    // Identitas aktor pengubah wajib ditentukan dari sesi server (bukan client)
    const actorModule =
      session.module === "Bidan" ? "Bidan" : "Meja Pendaftaran";
    const updated = await updateStatusMedis(id, parsed.data, {
      actorModule,
    });
    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    console.error("[updateStatusMedisAction] Error:", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(
        error,
        "Gagal memperbarui status medis warga.",
      ),
    };
  }
}

/**
 * Server Action Update Aturan Status Usia Tahap 1 (khusus modul Bidan).
 * Mengikuti pola hybrid serupa updateStatusMedisAction.
 */
export async function updateAturanStatusUsiaAction(
  rawInput: unknown,
): Promise<{
  success: boolean;
  data?: SaveAturanStatusUsiaResult;
  error?: string;
  locked?: boolean;
}> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengubah aturan Status Usia.",
    };
  }

  const parsed = updateStatusUsiaSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Data aturan Status Usia tidak valid.",
    };
  }

  try {
    const rules = hydrateAturanFromInput(parsed.data.aturan);
    const saved = await simpanAturanStatusUsia(rules, {
      actorModule: session.module,
      konfirmasiLintasForm: parsed.data.konfirmasi_lintas_form,
      requireCrossFormConfirmation: true,
    });
    return {
      success: true,
      data: saved,
    };
  } catch (error) {
    if (error instanceof AturanStatusUsiaLockedError) {
      return {
        success: false,
        locked: true,
        error: error.message,
      };
    }
    if (error instanceof AturanStatusUsiaCrossFormConfirmationError) {
      return {
        success: false,
        error: error.message,
      };
    }
    if (error instanceof AturanStatusUsiaValidationError) {
      return {
        success: false,
        error: error.message,
      };
    }
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal menyimpan aturan Status Usia.",
    };
  }
}

const PESAN_VALIDASI_ALOKASI_ANTREAN = new Set([
  "Warga telah didaftarkan, silahkan daftar warga yang lain",
  "Warga dengan status keaktifan Meninggal tidak dapat didaftarkan ke antrean.",
  "Warga dengan status keaktifan Pindah tidak dapat didaftarkan ke antrean.",
  "Batas maksimum nomor antrean harian (999) telah tercapai untuk kategori pelayanan ini.",
]);

/**
 * Server Action Alokasi Struk Antrean Pendaftaran (_Spesifik/Pendaftaran_Pendaftaran.md §1, §11, _Global/01.md §20.1).
 * Menghasilkan pratinjau struk antrean tanpa mengambil nomor antrean dari mesin / tanpa meng-increment counter.
 */
export async function allocateQueueReceiptAction(
  rawInput: unknown,
): Promise<{ success: boolean; data?: QueueReceiptAllocation; error?: string; alreadyRegistered?: boolean }> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Meja Pendaftaran") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Meja Pendaftaran yang berwenang mengalokasikan antrean.",
    };
  }

  const parsed = allocateQueueReceiptSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Payload pendaftaran tidak valid.",
    };
  }

  try {
    const allocation = await previewQueueReceipt({
      wargaId: parsed.data.wargaId,
      preventDuplicate: true,
    });
    return { success: true, data: allocation };
  } catch (error) {
    if (error instanceof Error && PESAN_VALIDASI_ALOKASI_ANTREAN.has(error.message)) {
      return {
        success: false,
        error: error.message,
        alreadyRegistered: error.message.includes("Warga telah didaftarkan"),
      };
    }

    console.error("[allocateQueueReceiptAction] Gagal menyiapkan pratinjau struk antrean:", {
      wargaId: parsed.data.wargaId,
      error,
    });

    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return {
        success: false,
        error: "Data warga tidak ditemukan. Silakan muat ulang halaman dan coba lagi.",
        alreadyRegistered: false,
      };
    }

    return {
      success: false,
      error: "Terjadi gangguan sementara pada sistem saat menyiapkan struk antrean. Silakan coba beberapa saat lagi.",
      alreadyRegistered: false,
    };
  }
}

/**
 * Server Action Konfirmasi Antrean Pendaftaran (_Spesifik/Pendaftaran_Pendaftaran.md §1, §12, _Global/01.md §20.1).
 * Nomor antrean baru diambil secara atomik dari counter saat tombol 'Cetak Struk' atau 'Lanjutkan Tanpa Cetak Struk' diklik.
 */
export async function confirmQueueReceiptAction(
  rawInput: unknown,
): Promise<{
  success: boolean;
  data?: ConfirmedQueueRegistration;
  error?: string;
  code?: string;
}> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Meja Pendaftaran") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Meja Pendaftaran yang berwenang mengonfirmasi antrean.",
    };
  }

  const parsed = confirmQueueReceiptSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Parameter antrean tidak valid.",
    };
  }

  try {
    const petugas = await requirePetugasAktifForWrite("Meja Pendaftaran");
    const petugasRef = {
      kaderId: petugas.kaderId,
      namaSnapshot: petugas.namaSnapshot,
    };

    if (parsed.data.allocationId && parsed.data.allocationId.trim() !== "") {
      const confirmed = await confirmQueueReceipt(parsed.data.allocationId, petugasRef);
      return { success: true, data: confirmed };
    }

    if (parsed.data.wargaId) {
      const confirmed = await registerAndConfirmQueueReceipt({
        wargaId: parsed.data.wargaId,
        idempotencyKey: parsed.data.idempotencyKey,
        petugas: petugasRef,
      });
      return { success: true, data: confirmed };
    }

    return {
      success: false,
      error: "Allocation ID atau Warga ID wajib diisi.",
    };
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return {
        success: false,
        code: error.code,
        error: error.message,
      };
    }
    return {
      success: false,
      error: error instanceof Error ? error.message : "Antrean tidak dapat dikonfirmasi.",
    };
  }
}

/**
 * Server Action Panggil Ulang Antrean Dilewati (_Spesifik/Pendaftaran_Riwayat_Pendaftaran.md §4, _Global/01.md §20.1, _Global/02.md §16.2).
 */
export async function panggilUlangAntreanAction(
  rawInput: unknown,
): Promise<{ success: boolean; version?: string; error?: string }> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Meja Pendaftaran") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Meja Pendaftaran yang berwenang memanggil ulang antrean.",
    };
  }

  const parsed = panggilUlangAntreanSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      success: false,
      error: parsed.error.errors[0]?.message ?? "Parameter panggil ulang tidak valid.",
    };
  }

  try {
    const result = await recallOperationalQueue(parsed.data.queueId);
    return { success: true, version: result.version };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Antrean tidak dapat dipanggil ulang.",
    };
  }
}


/**
 * Server Action Pengecekan Keunikan NIK Real-Time (§14.1, §14.3, §14.4).
 * Membedakan NIK milik record sendiri dengan milik warga lain saat Edit.
 */
export async function checkNikUniquenessAction(
  nik: string,
  excludeWargaId?: number,
): Promise<{ isUnique: boolean; message?: string }> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      isUnique: false,
      message: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan" && session.module !== "Meja Pendaftaran") {
    return {
      isUnique: false,
      message: "Akses ditolak.",
    };
  }

  const trimmed = typeof nik === "string" ? nik.trim() : "";
  if (!/^\d{16}$/.test(trimmed)) {
    return {
      isUnique: false,
      message: "NIK harus berjumlah tepat 16 digit angka.",
    };
  }

  let safeExcludeId: number | undefined = undefined;
  if (excludeWargaId !== undefined) {
    const parsedExclude = parseStrictPositiveInt(excludeWargaId);
    if (parsedExclude === null) {
      return {
        isUnique: false,
        message: "Parameter excludeWargaId tidak valid.",
      };
    }
    safeExcludeId = parsedExclude;
  }

  return checkNikUniqueness(trimmed, safeExcludeId);
}

// ─── Import Warga Server Actions (§12–§22, §24.2, _Global/01.md §20.1) ──────────

export type ValidateImportActionResult = {
  success: boolean;
  result?: ImportWargaValidationResult;
  error?: string;
};

export type ExecuteImportActionResult = {
  success: boolean;
  count?: number;
  error?: string;
};

/**
 * Server Action Validasi Berkas Excel Import Warga (§12.1, §12.2, §13).
 * Menerima FormData file Excel dan menghasilkan laporan validasi All-or-Nothing.
 */
export async function validateImportWargaAction(
  formData: FormData,
): Promise<ValidateImportActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang memvalidasi berkas import warga.",
    };
  }

  try {
    const file = formData.get("file");
    if (!(file instanceof File)) {
      return {
        success: false,
        error: "Berkas Excel tidak ditemukan dalam permintaan.",
      };
    }
    if (file.size > MAX_IMPORT_FILE_SIZE_BYTES) {
      return {
        success: false,
        error: "Ukuran file melebihi batas maksimal 5 MB.",
      };
    }
    if (!file.name.toLowerCase().endsWith(".xlsx")) {
      return {
        success: false,
        error: "Format file tidak valid. Hanya berkas berformat .xlsx yang diterima.",
      };
    }

    const arrayBuffer = await file.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    const validationResult = await parseAndValidateImportExcel(
      buffer,
      file.name,
    );

    return {
      success: true,
      result: validationResult,
    };
  } catch (error) {
    console.error("[validateImportWargaAction] Error:", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(
        error,
        "Gagal memproses validasi berkas import warga.",
      ),
    };
  }
}

export async function executeImportWargaAction(
  rows: ImportWargaRowInput[],
): Promise<ExecuteImportActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengeksekusi import data warga.",
    };
  }

  try {
    const result = await executeImportWarga(rows);
    const namaBidan = await resolveNamaBidanAktif(session.name);
    await recordLogAktivitas({
      kategori_aktivitas: "Data Warga",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: `Import data warga berhasil: ${result.count} data warga baru ditambahkan`,
    });
    return {
      success: true,
      count: result.count,
    };
  } catch (error) {
    console.error("[executeImportWargaAction] Error:", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(
        error,
        "Terjadi kesalahan saat menyimpan data import warga.",
      ),
    };
  }
}

// ─── Data Kader Server Actions (_Spesifik/Bidan_User.md §2, _Global/01.md §20.1) ─

import {
  createKader,
  updateKader,
  softDeleteKader,
  deleteKader,
  reorderKader,
  checkNikKaderUniqueness,
  saveUploadedFotoKader,
  type KaderWithDerived,
} from "@/server/kader";
import {
  createKaderSchema,
  updateKaderSchema,
  reorderKaderSchema,
  validateFotoKaderFile,
  MAX_FOTO_KADER_SIZE,
  ERROR_FOTO_KADER_FORMAT,
  ERROR_FOTO_KADER_SIZE,
} from "@/lib/validations/kader";
import { revalidatePath } from "next/cache";

export type KaderActionResult = {
  success: boolean;
  data?: KaderWithDerived;
  error?: string;
};

export type ReorderKaderActionResult = {
  success: boolean;
  data?: KaderWithDerived[];
  error?: string;
};

/**
 * Server Action Tambah Data Kader (_Spesifik/Bidan_User.md §2.2).
 * Mendukung input JSON murni maupun FormData (dengan file foto upload).
 */
export async function createKaderAction(
  rawInput: unknown,
): Promise<KaderActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengelola data kader.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};
    let pendingFotoFile: { buffer: Buffer; name: string } | null = null;

    if (rawInput instanceof FormData) {
      const formData = rawInput;
      payload = {
        nik: (formData.get("nik") as string)?.trim() || null,
        nama_kader: (formData.get("nama_kader") as string) || "",
        tanggal_lahir: ((formData.get("tanggal_lahir") as string) || "").trim() || null,
        rt_rw: (formData.get("rt_rw") as string) || "",
        no_hp: ((formData.get("no_hp") as string) || "").trim() || null,
        jabatan: (formData.get("jabatan") as string) || "",
        kategori_kader: (formData.get("kategori_kader") as string) || "",
        status_keaktifan_kader:
          (formData.get("status_keaktifan_kader") as string) || "Aktif",
        foto_profil: (formData.get("foto_profil") as string) || null,
      };

      const rawFoto = formData.get("foto_file");
      if (rawFoto instanceof File && rawFoto.size > 0) {
        if (rawFoto.size > MAX_FOTO_KADER_SIZE) {
          return { success: false, error: ERROR_FOTO_KADER_SIZE };
        }
        const fileCheck = validateFotoKaderFile(rawFoto);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const buffer = Buffer.from(await rawFoto.arrayBuffer());
        if (buffer.length > MAX_FOTO_KADER_SIZE) {
          return { success: false, error: ERROR_FOTO_KADER_SIZE };
        }
        if (!detectImageMagicBytes(buffer)) {
          return { success: false, error: ERROR_FOTO_KADER_FORMAT };
        }
        pendingFotoFile = { buffer, name: rawFoto.name };
        payload.foto_profil = null;
      }
    } else if (typeof rawInput === "object" && rawInput !== null) {
      payload = { ...(rawInput as Record<string, unknown>) };
    }

    const parsed = createKaderSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message ?? "Data input kader tidak valid.",
      };
    }

    const finalData = { ...parsed.data };
    if (pendingFotoFile) {
      const uploadedPath = await saveUploadedFotoKader(
        pendingFotoFile.buffer,
        pendingFotoFile.name,
      );
      newlyUploadedPath = uploadedPath;
      finalData.foto_profil = uploadedPath;
    }

    const created = await createKader(finalData);
    const namaBidan = await resolveNamaBidanAktif(session.name);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: `Menambahkan kader baru: ${created.nama_kader}`,
    });
    try {
      revalidatePath("/");
      revalidatePath("/bidan/user");
      revalidatePath("/bidan/user/data-kader");
      revalidatePath("/bidan/user/rolling-tugas");
    } catch {
      // revalidatePath fallback di non-runtime context
    }

    return {
      success: true,
      data: created,
    };
  } catch (error) {
    if (newlyUploadedPath) {
      await deleteUploadedFile(newlyUploadedPath);
    }
    console.error("[createKaderAction] Error:", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(
        error,
        "Gagal menambahkan data kader.",
        ["NIK sudah terdaftar.", ERROR_FOTO_KADER_FORMAT, ERROR_FOTO_KADER_SIZE],
      ),
    };
  }
}

export async function updateKaderAction(
  id: number,
  rawInput: unknown,
): Promise<KaderActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengelola data kader.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};
    let pendingFotoFile: { buffer: Buffer; name: string } | null = null;

    if (rawInput instanceof FormData) {
      const formData = rawInput;
      const getField = (name: string) => {
        const val = formData.get(name);
        return val !== null ? (val as string) : undefined;
      };

      const rawTanggalLahir = getField("tanggal_lahir");
      const rawNoHp = getField("no_hp");
      payload = {
        nik: getField("nik") !== undefined ? ((getField("nik") as string)?.trim() || null) : undefined,
        nama_kader: getField("nama_kader"),
        tanggal_lahir: rawTanggalLahir !== undefined ? (rawTanggalLahir.trim() || null) : undefined,
        rt_rw: getField("rt_rw"),
        no_hp: rawNoHp !== undefined ? (rawNoHp.trim() || null) : undefined,
        jabatan: getField("jabatan"),
        kategori_kader: getField("kategori_kader"),
        status_keaktifan_kader: getField("status_keaktifan_kader"),
      };

      if (formData.has("foto_profil")) {
        payload.foto_profil = (formData.get("foto_profil") as string) || null;
      }

      const rawFoto = formData.get("foto_file");
      if (rawFoto instanceof File && rawFoto.size > 0) {
        if (rawFoto.size > MAX_FOTO_KADER_SIZE) {
          return { success: false, error: ERROR_FOTO_KADER_SIZE };
        }
        const fileCheck = validateFotoKaderFile(rawFoto);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const buffer = Buffer.from(await rawFoto.arrayBuffer());
        if (buffer.length > MAX_FOTO_KADER_SIZE) {
          return { success: false, error: ERROR_FOTO_KADER_SIZE };
        }
        if (!detectImageMagicBytes(buffer)) {
          return { success: false, error: ERROR_FOTO_KADER_FORMAT };
        }
        pendingFotoFile = { buffer, name: rawFoto.name };
        delete payload.foto_profil;
      }
    } else if (typeof rawInput === "object" && rawInput !== null) {
      payload = { ...(rawInput as Record<string, unknown>) };
    }

    const parsed = updateKaderSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message ?? "Data pembaruan kader tidak valid.",
      };
    }

    const finalData = { ...parsed.data };
    if (pendingFotoFile) {
      const uploadedPath = await saveUploadedFotoKader(
        pendingFotoFile.buffer,
        pendingFotoFile.name,
      );
      newlyUploadedPath = uploadedPath;
      finalData.foto_profil = uploadedPath;
    }

    const updated = await updateKader(id, finalData);
    const namaBidan = await resolveNamaBidanAktif(session.name);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Info",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: `Memperbarui data kader: ${updated.nama_kader}`,
    });
    try {
      revalidatePath("/");
      revalidatePath("/bidan/user");
      revalidatePath("/bidan/user/data-kader");
      revalidatePath("/bidan/user/rolling-tugas");
    } catch {
      // revalidatePath fallback di non-runtime context
    }

    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    if (newlyUploadedPath) {
      await deleteUploadedFile(newlyUploadedPath);
    }
    console.error("[updateKaderAction] Error:", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(
        error,
        "Gagal memperbarui data kader.",
        [
          "NIK sudah terdaftar.",
          "Data kader tidak ditemukan.",
          ERROR_FOTO_KADER_FORMAT,
          ERROR_FOTO_KADER_SIZE,
        ],
      ),
    };
  }
}

export async function deleteKaderAction(
  id: number,
): Promise<KaderActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang menghapus data kader.",
    };
  }

  try {
    const deleted = await deleteKader(id);
    const namaBidan = await resolveNamaBidanAktif(session.name);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Warning",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: `Menghapus data kader: ${deleted.nama_kader}`,
    });
    try {
      revalidatePath("/");
      revalidatePath("/bidan/user");
      revalidatePath("/bidan/user/data-kader");
      revalidatePath("/bidan/user/rolling-tugas");
    } catch {
      // revalidatePath fallback di non-runtime context
    }

    return {
      success: true,
      data: deleted,
    };
  } catch (error) {
    console.error("[deleteKaderAction] Error:", error);
    return {
      success: false,
      error: "Gagal menghapus data kader.",
    };
  }
}

export const softDeleteKaderAction = deleteKaderAction;

export async function reorderKaderAction(
  orderedIds: unknown,
): Promise<ReorderKaderActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengatur urutan data kader.",
    };
  }

  try {
    const parsed = reorderKaderSchema.safeParse({ orderedIds });
    if (!parsed.success) {
      return {
        success: false,
        error: parsed.error.errors[0]?.message ?? "Data urutan kader tidak valid.",
      };
    }

    const data = await reorderKader(parsed.data);
    const namaBidan = await resolveNamaBidanAktif(session.name);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Info",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: "Memperbarui urutan tampil data kader posyandu",
    });

    try {
      revalidatePath("/");
      revalidatePath("/bidan/user");
      revalidatePath("/bidan/user/data-kader");
      revalidatePath("/bidan/user/rolling-tugas");
    } catch {
      // revalidatePath fallback di non-runtime context
    }

    return {
      success: true,
      data,
    };
  } catch (error) {
    console.error("[reorderKaderAction] Error:", error);
    return {
      success: false,
      error: "Gagal menyimpan perubahan urutan kader.",
    };
  }
}

export async function checkNikKaderUniquenessAction(
  nik?: string | null,
  excludeKaderId?: number,
): Promise<{ isUnique: boolean; message?: string }> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      isUnique: false,
      message: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      isUnique: false,
      message: "Akses ditolak.",
    };
  }

  if (!nik || typeof nik !== "string" || !nik.trim()) {
    return {
      isUnique: true,
    };
  }

  const trimmed = nik.trim();
  if (!/^\d{16}$/.test(trimmed)) {
    return {
      isUnique: false,
      message: "NIK kader harus berjumlah tepat 16 digit angka.",
    };
  }

  let safeExcludeId: number | undefined = undefined;
  if (excludeKaderId !== undefined) {
    const parsedExclude = parseStrictPositiveInt(excludeKaderId);
    if (parsedExclude === null) {
      return {
        isUnique: false,
        message: "Parameter excludeKaderId tidak valid.",
      };
    }
    safeExcludeId = parsedExclude;
  }

  return checkNikKaderUniqueness(trimmed, safeExcludeId);
}

// ─── Struktur Organisasi Server Actions (revisi.md Bagian C, D, E) ────────────

import {
  saveUploadedFotoStruktur,
  getStrukturOrganisasiGrouped,
  saveStrukturOrganisasiBatch,
  type KelompokOrganisasiGroup,
} from "@/server/struktur-organisasi";
import {
  saveStrukturBatchSchema,
} from "@/lib/validations/struktur-organisasi";

export type SaveStrukturBatchResult = {
  success: boolean;
  data?: KelompokOrganisasiGroup[];
  error?: string;
};

export async function getStrukturOrganisasiGroupedAction(
  kategori: "PKD" | "FKD",
): Promise<{ success: boolean; data?: KelompokOrganisasiGroup[]; error?: string }> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengakses struktur organisasi.",
    };
  }

  try {
    const data = await getStrukturOrganisasiGrouped(kategori);
    return { success: true, data };
  } catch (err) {
    console.error("[getStrukturOrganisasiGroupedAction] Error:", err);
    return {
      success: false,
      error: "Gagal memuat data struktur organisasi.",
    };
  }
}

export async function saveStrukturOrganisasiBatchAction(
  kategori: "PKD" | "FKD",
  groupsRaw: unknown,
): Promise<SaveStrukturBatchResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengelola struktur organisasi.",
    };
  }

  try {
    const parsed = saveStrukturBatchSchema.parse({
      kategori_organisasi: kategori,
      kelompok: groupsRaw,
    });

    const result = await saveStrukturOrganisasiBatch(kategori, parsed.kelompok);
    const namaBidan = await resolveNamaBidanAktif(session.name);

    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: `Menyimpan pembaruan susunan struktur organisasi ${kategori}`,
    });

    try {
      revalidatePath("/");
      revalidatePath("/bidan/user/struktur-organisasi");
    } catch {
      // ignore
    }

    return {
      success: true,
      data: result,
    };
  } catch (err) {
    console.error("[saveStrukturOrganisasiBatchAction] Error:", err);
    return {
      success: false,
      error: "Gagal menyimpan struktur organisasi.",
    };
  }
}

export async function uploadFotoStrukturAction(
  formData: FormData,
): Promise<{ success: boolean; url?: string; error?: string }> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengunggah foto profil struktur.",
    };
  }

  try {
    const fotoFile = formData.get("foto_file");
    if (!(fotoFile instanceof File) || fotoFile.size === 0) {
      return { success: false, error: "Berkas foto tidak ditemukan." };
    }

    if (fotoFile.size > 1 * 1024 * 1024) {
      return { success: false, error: "Batas max file foto profil 1 MB." };
    }

    const lowerName = fotoFile.name.toLowerCase();
    if (!lowerName.endsWith(".jpg") && !lowerName.endsWith(".jpeg") && !lowerName.endsWith(".png")) {
      return { success: false, error: "Format foto profil hanya boleh .jpg atau .png." };
    }

    const buffer = Buffer.from(await fotoFile.arrayBuffer());
    if (buffer.length > 1 * 1024 * 1024) {
      return { success: false, error: "Batas max file foto profil 1 MB." };
    }
    if (!detectImageMagicBytes(buffer)) {
      return { success: false, error: "Format foto profil hanya boleh .jpg atau .png." };
    }

    const uploadedPath = await saveUploadedFotoStruktur(buffer, fotoFile.name);

    return { success: true, url: uploadedPath };
  } catch (err) {
    console.error("[uploadFotoStrukturAction] Error:", err);
    return {
      success: false,
      error: "Gagal mengunggah foto profil.",
    };
  }
}

// ─── Rolling Tugas Server Actions (_Spesifik/Bidan_User.md §3, _Global/01.md §20.1) ─

import {
  eksekusiRollingTugas,
  simpanRevisiRolling,
  getPilihanKaderPengganti,
  getFormasiAktif,
  type PenugasanKaderItem,
} from "@/server/penugasan";
import {
  simpanRevisiRollingSchema,
} from "@/lib/validations/kader";

export type RollingActionResult = {
  success: boolean;
  message?: string;
  data?: PenugasanKaderItem[];
  warning?: string;
  error?: string;
};

/**
 * Server Action Pemicu Rolling Tugas (§3.1, §3.2).
 */
export async function eksekusiRollingAction(
  rw?: string
): Promise<RollingActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengeksekusi rolling tugas.",
    };
  }

  try {
    const hasil = await eksekusiRollingTugas(rw);
    const formasiAktif = await getFormasiAktif();
    const namaBidan = await resolveNamaBidanAktif(session.name);
    const rwLabel = rw ? (rw.toUpperCase().startsWith("RW") ? rw.toUpperCase() : `RW ${rw}`) : "";
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: rwLabel
        ? `Menjalankan eksekusi rolling penugasan kader posyandu ${rwLabel}`
        : "Menjalankan eksekusi rolling penugasan kader posyandu",
    });

    try {
      revalidatePath("/bidan/user");
      revalidatePath("/bidan/user/rolling-tugas");
    } catch {
      // revalidatePath fallback di non-runtime context
    }

    return {
      success: true,
      message: hasil.message,
      data: formasiAktif,
      warning: hasil.warning,
    };
  } catch (error) {
    console.error("[eksekusiRollingAction] Error:", error);
    return {
      success: false,
      error: "Gagal menjalankan rolling tugas.",
    };
  }
}

export async function simpanRevisiRollingAction(
  rawInput: unknown
): Promise<RollingActionResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang merevisi formasi rolling tugas.",
    };
  }

  try {
    const parsed = simpanRevisiRollingSchema.safeParse(rawInput);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message || "Format data revisi tidak valid.",
      };
    }

    const hasil = await simpanRevisiRolling(parsed.data);
    const formasiAktif = await getFormasiAktif();
    const namaBidan = await resolveNamaBidanAktif(session.name);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Warning",
      nama_aktor_snapshot: namaBidan,
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: "Menyimpan revisi formasi penugasan kader posyandu",
    });

    try {
      revalidatePath("/bidan/user");
      revalidatePath("/bidan/user/rolling-tugas");
    } catch {
      // revalidatePath fallback di non-runtime context
    }

    return {
      success: true,
      message: hasil.message,
      data: formasiAktif,
    };
  } catch (error) {
    console.error("[simpanRevisiRollingAction] Error:", error);
    return {
      success: false,
      error: "Gagal menyimpan formasi revisi rolling.",
    };
  }
}

export async function getPilihanKaderPenggantiAction() {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengakses daftar kader pengganti.",
    };
  }

  try {
    const data = await getPilihanKaderPengganti();
    return { success: true, data };
  } catch (error) {
    console.error("[getPilihanKaderPenggantiAction] Error:", error);
    return {
      success: false,
      error: "Gagal memuat daftar kader pengganti.",
    };
  }
}

export async function ubahSandiAction(
  rawInput: unknown,
): Promise<UbahSandiResult> {
  const session = await verifyActiveSession();
  if (!session) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengelola kata sandi akun.",
    };
  }

  try {
    const parsed = ubahSandiSchema.safeParse(rawInput);
    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0] ? String(issue.path[0]) : "general";
        if (!fieldErrors[field]) {
          fieldErrors[field] = issue.message;
        }
      }
      return {
        success: false,
        error: parsed.error.issues[0]?.message || "Validasi gagal.",
        fieldErrors,
      };
    }

    const namaBidan = await resolveNamaBidanAktif(session.name);
    const result = await ubahSandi(parsed.data, namaBidan);

    if (result.success) {
      try {
        revalidatePath("/bidan/user");
        revalidatePath("/bidan/user/account");
      } catch {
        // Fallback di non-runtime context
      }
    }

    return result;
  } catch (error) {
    console.error("[ubahSandiAction] Error:", error);
    return {
      success: false,
      error: "Gagal memperbarui kata sandi.",
    };
  }
}

// ─── Profil Bidan Server Actions (_Spesifik/Bidan_User.md §5, _Global/01.md §20.1) ─

import {
  getBidanProfile,
  getRiwayatBidan,
  updateBidanProfile,
  gantiBidanProfile,
  saveUploadedFotoBidan,
  type BidanWithDerived,
  type RiwayatBidanItem,
} from "@/server/bidan-profile";
import {
  validateFotoBidanFile,
  updateBidanSchema,
  gantiBidanSchema,
  MAX_FOTO_BIDAN_SIZE,
  ERROR_FOTO_BIDAN_SIZE,
  ERROR_FOTO_BIDAN_FORMAT,
  type GantiBidanInput,
} from "@/lib/validations/bidan";

export type BidanActionResult = {
  success: boolean;
  data?: BidanWithDerived;
  error?: string;
};

/**
 * Server Action Pembaruan Profil Bidan (§5.1–§5.5).
 * Mendukung mutasi melalui FormData (dengan file upload foto profil) maupun JSON.
 * Menjamin sinkronisasi dua arah email ke akun_modul dan kontak landing page.
 */
const ALLOWED_BIDAN_PROFILE_ERRORS = new Set([
  "Data profil Bidan tidak ditemukan.",
  "NIK sudah terdaftar pada data Bidan lain.",
  "Email sudah digunakan oleh akun modul lain.",
  "Email sudah terdaftar.",
  "Akun modul Bidan tidak ditemukan.",
  "Kata sandi akun salah. Otorisasi serah terima jabatan ditolak.",
  "Data NIK dan nama bidan baru sama dengan bidan aktif saat ini. Gunakan tombol Edit Profil untuk memperbarui atau mengoreksi data bidan aktif.",
]);

export async function updateBidanProfileAction(
  rawInput: unknown,
): Promise<BidanActionResult> {
  const session = await verifyActiveSession(["Bidan"]);
  if (!session) {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang memperbarui profil Bidan.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};
    let pendingFotoBuffer: { buffer: Buffer; name: string } | null = null;

    if (rawInput instanceof FormData) {
      const formData = rawInput;
      const getField = (name: string) => {
        const val = formData.get(name);
        return typeof val === "string" ? val : undefined;
      };

      const nikVal = getField("nik");
      payload = {
        ...(nikVal ? { nik: nikVal } : {}),
        nama_bidan: getField("nama_bidan"),
        tanggal_lahir: getField("tanggal_lahir"),
        alamat: getField("alamat"),
        rt_rw: getField("rt_rw"),
        no_hp: getField("no_hp"),
        email: getField("email"),
      };

      const rawFoto = formData.get("foto_file");
      if (rawFoto instanceof File && rawFoto.size > 0) {
        if (rawFoto.size > MAX_FOTO_BIDAN_SIZE) {
          return { success: false, error: ERROR_FOTO_BIDAN_SIZE };
        }
        const fileCheck = validateFotoBidanFile(rawFoto);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const buffer = Buffer.from(await rawFoto.arrayBuffer());
        if (!detectImageMagicBytes(buffer)) {
          return { success: false, error: ERROR_FOTO_BIDAN_FORMAT };
        }
        pendingFotoBuffer = { buffer, name: rawFoto.name };
      } else if (formData.has("foto_profil")) {
        const fotoProfilVal = getField("foto_profil");
        payload.foto_profil = fotoProfilVal || null;
      }
    } else if (typeof rawInput === "object" && rawInput !== null && !Array.isArray(rawInput)) {
      payload = { ...(rawInput as Record<string, unknown>) };
    } else {
      return { success: false, error: "Format data profil Bidan tidak valid." };
    }

    // Validasi Zod seluruh field teks/foto path SEBELUM mengunggah berkas ke storage
    const parsed = updateBidanSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          "Data profil Bidan tidak memenuhi ketentuan validasi.",
      };
    }

    const finalPayload: Record<string, unknown> = { ...parsed.data };
    if (pendingFotoBuffer) {
      const uploadedPath = await saveUploadedFotoBidan(
        pendingFotoBuffer.buffer,
        pendingFotoBuffer.name,
      );
      newlyUploadedPath = uploadedPath;
      finalPayload.foto_profil = uploadedPath;
    }

    const updated = await updateBidanProfile(finalPayload);

    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    if (newlyUploadedPath) {
      await deleteUploadedFile(newlyUploadedPath);
    }
    console.error("[updateBidanProfileAction]", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(
        error,
        "Gagal memperbarui data profil Bidan.",
        ALLOWED_BIDAN_PROFILE_ERRORS,
      ),
    };
  }
}

/**
 * Server Action Serah Terima / Pergantian Personil Bidan Baru.
 * Mendukung mutasi melalui FormData (termasuk upload foto profil) maupun JSON.
 * Memverifikasi kata sandi akun saat ini untuk otorisasi serah terima jabatan.
 */
export async function gantiBidanAction(
  rawInput: unknown,
): Promise<BidanActionResult> {
  const session = await verifyActiveSession(["Bidan"]);
  if (!session) {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang melakukan serah terima jabatan Bidan.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};
    let pendingFotoBuffer: { buffer: Buffer; name: string } | null = null;

    if (rawInput instanceof FormData) {
      const formData = rawInput;
      const getField = (name: string) => {
        const val = formData.get(name);
        return typeof val === "string" ? val : undefined;
      };

      payload = {
        nik: getField("nik"),
        nama_bidan: getField("nama_bidan"),
        tanggal_lahir: getField("tanggal_lahir"),
        alamat: getField("alamat"),
        rt_rw: getField("rt_rw"),
        no_hp: getField("no_hp"),
        email: getField("email"),
        tanggal_selesai: getField("tanggal_selesai"),
        alasan_pergantian: getField("alasan_pergantian"),
        password_konfirmasi: getField("password_konfirmasi"),
        ganti_password_baru: formData.get("ganti_password_baru") === "true",
        password_baru: getField("password_baru"),
        konfirmasi_password_baru: getField("konfirmasi_password_baru"),
        cabut_push_lama: formData.has("cabut_push_lama")
          ? formData.get("cabut_push_lama") === "true"
          : true,
        foto_profil: null,
      };

      const rawFoto = formData.get("foto_file");
      if (rawFoto instanceof File && rawFoto.size > 0) {
        if (rawFoto.size > MAX_FOTO_BIDAN_SIZE) {
          return { success: false, error: ERROR_FOTO_BIDAN_SIZE };
        }
        const fileCheck = validateFotoBidanFile(rawFoto);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const buffer = Buffer.from(await rawFoto.arrayBuffer());
        if (!detectImageMagicBytes(buffer)) {
          return { success: false, error: ERROR_FOTO_BIDAN_FORMAT };
        }
        pendingFotoBuffer = { buffer, name: rawFoto.name };
      }
    } else if (typeof rawInput === "object" && rawInput !== null && !Array.isArray(rawInput)) {
      payload = { ...(rawInput as Record<string, unknown>) };
    } else {
      return { success: false, error: "Format data serah terima jabatan tidak valid." };
    }

    // Validasi Zod + kata sandi akun saat ini SEBELUM mengunggah file foto ke storage
    const parsed = gantiBidanSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        success: false,
        error:
          parsed.error.issues[0]?.message ||
          "Data serah terima jabatan Bidan tidak valid.",
      };
    }

    if (pendingFotoBuffer) {
      const akunBidan = await prisma.akun_modul.findUnique({
        where: { id: session.id },
        select: { password: true },
      });
      if (!akunBidan) {
        return { success: false, error: "Akun modul Bidan tidak ditemukan." };
      }
      const passwordOk = await bcrypt.compare(
        parsed.data.password_konfirmasi,
        akunBidan.password,
      );
      if (!passwordOk) {
        return {
          success: false,
          error: "Kata sandi akun salah. Otorisasi serah terima jabatan ditolak.",
        };
      }

      const uploadedPath = await saveUploadedFotoBidan(
        pendingFotoBuffer.buffer,
        pendingFotoBuffer.name,
      );
      newlyUploadedPath = uploadedPath;
      payload.foto_profil = uploadedPath;
    }

    const updated = await gantiBidanProfile(
      payload as unknown as GantiBidanInput,
    );

    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    if (newlyUploadedPath) {
      await deleteUploadedFile(newlyUploadedPath);
    }
    console.error("[gantiBidanAction]", error);
    const dynamicSerahTerimaMsg =
      error instanceof Error &&
      error.message.startsWith("Tanggal serah terima (")
        ? error.message
        : null;
    return {
      success: false,
      error:
        dynamicSerahTerimaMsg ??
        sanitizeClientErrorMessage(
          error,
          "Gagal melakukan serah terima jabatan Bidan.",
          ALLOWED_BIDAN_PROFILE_ERRORS,
        ),
    };
  }
}

// ─── Log Aktivitas Server Actions (_Spesifik/Bidan_User.md §6, _Global/01.md §20.1) ─

/**
 * Server Action Fetch Log Aktivitas Paginated (§6.2, §6.8, §6.9, §6.10).
 * Digunakan untuk infinite scroll dan filter riwayat audit trail log aktivitas.
 */
export async function fetchLogAktivitasAction(
  filter: GetLogAktivitasFilter
): Promise<PaginatedLogResult> {
  const session = await verifyActiveSession(["Bidan"]);
  if (!session) {
    throw new Error("Akses ditolak: Hanya modul Bidan yang berwenang mengakses log aktivitas.");
  }
  return getLogAktivitasPaginated(filter);
}

/**
 * Server Action Pengambilan Formasi Penugasan Kader Aktif (§3)
 */
export async function getFormasiAktifAction(): Promise<{
  success: boolean;
  data?: PenugasanKaderItem[];
  error?: string;
}> {
  const session = await verifyActiveSession(["Bidan"]);
  if (!session) {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengakses formasi aktif.",
    };
  }

  try {
    const data = await getFormasiAktif();
    return { success: true, data };
  } catch (error) {
    console.error("[getFormasiAktifAction]", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(error, "Gagal memuat formasi aktif."),
    };
  }
}

/**
 * Server Action Pengambilan Daftar Akun Modul Canonical (§4)
 */
export async function listAkunModulAction(): Promise<{
  success: boolean;
  data?: AkunModulItem[];
  error?: string;
}> {
  const session = await verifyActiveSession(["Bidan"]);
  if (!session) {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengakses daftar akun modul.",
    };
  }

  try {
    const data = await listAkunModul();
    return { success: true, data };
  } catch (error) {
    console.error("[listAkunModulAction]", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(error, "Gagal memuat daftar akun modul."),
    };
  }
}

/**
 * Server Action Pengambilan Profil Bidan Aktif (§5)
 */
export async function getBidanProfileAction(): Promise<{
  success: boolean;
  data?: BidanWithDerived | null;
  error?: string;
}> {
  const session = await verifyActiveSession(["Bidan"]);
  if (!session) {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengakses profil Bidan.",
    };
  }

  try {
    const data = await getBidanProfile();
    return { success: true, data };
  } catch (error) {
    console.error("[getBidanProfileAction]", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(error, "Gagal memuat profil bidan."),
    };
  }
}

/**
 * Server Action Pengambilan Riwayat Arsip Bidan Sebelumnya (hanya baca).
 * Khusus modul Bidan. Tidak menyediakan aksi edit maupun hapus.
 */
export async function getRiwayatBidanAction(): Promise<{
  success: boolean;
  data?: RiwayatBidanItem[];
  error?: string;
}> {
  const session = await verifyActiveSession(["Bidan"]);
  if (!session) {
    return {
      success: false,
      error:
        "Akses ditolak: Hanya modul Bidan yang berwenang mengakses riwayat Bidan.",
    };
  }

  try {
    const data = await getRiwayatBidan();
    return { success: true, data };
  } catch (error) {
    console.error("[getRiwayatBidanAction]", error);
    return {
      success: false,
      error: sanitizeClientErrorMessage(error, "Gagal memuat riwayat Bidan."),
    };
  }
}

