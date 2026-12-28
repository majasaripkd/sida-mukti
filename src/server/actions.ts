"use server";

import "server-only";

import { Prisma } from "@prisma/client";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";

import { auth, signIn, signOut, authModuleStorage } from "@/lib/auth";
import { getDestinationForModule, isModuleName, type ModuleName } from "@/lib/auth.config";
import prisma from "@/lib/prisma";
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
    const session = await auth();
    userModule = session?.user?.module;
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

  // Eksekusi autentikasi terpusat pada satu pintu (signIn / authorize) tanpa pemanggilan database/bcrypt ganda
  try {
    const store: { account?: { nama_modul: ModuleName; email_modul: string } } = {};

    await authModuleStorage.run(store, async () => {
      await signIn("credentials", {
        email_modul,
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

    if (callbackUrl && callbackUrl.startsWith("/") && !callbackUrl.startsWith("//")) {
      const expectedPrefix = defaultDestination.replace("/dashboard", "");
      if (callbackUrl.startsWith(expectedPrefix)) {
        targetRedirect = callbackUrl;
      }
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan" && session.user.module !== "Meja Pendaftaran") {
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Meja Pendaftaran" && session.user.module !== "Bidan") {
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan" && session.user.module !== "Meja Pendaftaran") {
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
      await recordLogAktivitas({
        kategori_aktivitas: "Data Warga",
        jenis_ikon_status: "Info",
        nama_aktor_snapshot: "Petugas Modul",
        jabatan_aktor_snapshot: "Meja Pendaftaran",
        deskripsi_aktivitas: `Pembaruan tanggal lahir warga ${updated.nama} memicu penyesuaian Status Usia`,
      });
    }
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
      error: "Gagal memperbarui data warga.",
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Meja Pendaftaran" && session.user.module !== "Bidan") {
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
      session.user.module === "Bidan" ? "Bidan" : "Meja Pendaftaran";
    const updated = await updateStatusMedis(id, parsed.data, {
      actorModule,
    });
    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Gagal memperbarui status medis warga.",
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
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
      actorModule: session.user.module,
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Meja Pendaftaran") {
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Meja Pendaftaran") {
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Meja Pendaftaran") {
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
  const session = await auth();
  if (!session?.user) {
    return {
      isUnique: false,
      message: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }

  if (!nik || typeof nik !== "string" || nik.trim().length !== 16) {
    return {
      isUnique: false,
      message: "NIK harus berjumlah tepat 16 digit angka.",
    };
  }

  return checkNikUniqueness(nik.trim(), excludeWargaId);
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang memvalidasi berkas import warga.",
    };
  }

  try {
    const file = formData.get("file") as File | null;
    if (!file) {
      return {
        success: false,
        error: "Berkas Excel tidak ditemukan dalam permintaan.",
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal memproses validasi berkas import warga.",
    };
  }
}

/**
 * Server Action Eksekusi Import Warga (§12.4, §13.4, §24.2).
 * Menyimpan seluruh data baris yang valid ke database dalam Atomic Transaction.
 */
export async function executeImportWargaAction(
  rows: ImportWargaRowInput[],
): Promise<ExecuteImportActionResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengeksekusi import data warga.",
    };
  }

  try {
    const result = await executeImportWarga(rows);
    await recordLogAktivitas({
      kategori_aktivitas: "Data Warga",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: "Bidan Desa",
      jabatan_aktor_snapshot: "Bidan",
      deskripsi_aktivitas: `Import data warga berhasil: ${result.count} data warga baru ditambahkan`,
    });
    return {
      success: true,
      count: result.count,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Terjadi kesalahan saat menyimpan data import warga.",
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengelola data kader.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};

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
      };

      const fotoFile = formData.get("foto_file") as File | null;
      if (fotoFile && fotoFile.size > 0) {
        const fileCheck = validateFotoKaderFile(fotoFile);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const arrayBuffer = await fotoFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const uploadedPath = await saveUploadedFotoKader(buffer, fotoFile.name);
        newlyUploadedPath = uploadedPath;
        payload.foto_profil = uploadedPath;
      } else {
        payload.foto_profil = (formData.get("foto_profil") as string) || null;
      }
    } else if (typeof rawInput === "object" && rawInput !== null) {
      payload = { ...(rawInput as Record<string, unknown>) };
    }

    const parsed = createKaderSchema.safeParse(payload);
    if (!parsed.success) {
      if (newlyUploadedPath) {
        await deleteUploadedFile(newlyUploadedPath);
      }
      return {
        success: false,
        error: parsed.error.errors[0]?.message ?? "Data input kader tidak valid.",
      };
    }

    const created = await createKader(parsed.data);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: "Bidan Desa",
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal menambahkan data kader.",
    };
  }
}

/**
 * Server Action Edit Data Kader (_Spesifik/Bidan_User.md §2.3, _Global/03.md §17.2).
 */
export async function updateKaderAction(
  id: number,
  rawInput: unknown,
): Promise<KaderActionResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengelola data kader.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};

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

      const fotoFile = formData.get("foto_file") as File | null;
      if (fotoFile && fotoFile.size > 0) {
        const fileCheck = validateFotoKaderFile(fotoFile);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const arrayBuffer = await fotoFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const uploadedPath = await saveUploadedFotoKader(buffer, fotoFile.name);
        newlyUploadedPath = uploadedPath;
        payload.foto_profil = uploadedPath;
      } else if (formData.has("foto_profil")) {
        payload.foto_profil = (formData.get("foto_profil") as string) || null;
      }
    } else if (typeof rawInput === "object" && rawInput !== null) {
      payload = { ...(rawInput as Record<string, unknown>) };
    }

    const parsed = updateKaderSchema.safeParse(payload);
    if (!parsed.success) {
      if (newlyUploadedPath) {
        await deleteUploadedFile(newlyUploadedPath);
      }
      return {
        success: false,
        error: parsed.error.errors[0]?.message ?? "Data pembaruan kader tidak valid.",
      };
    }

    const updated = await updateKader(id, parsed.data);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Info",
      nama_aktor_snapshot: "Bidan Desa",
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal memperbarui data kader.",
    };
  }
}

/**
 * Server Action Hapus Data Kader.
 * Menghapus record fisik data kader dari database dan membersihkan foto profil jika ada.
 */
export async function deleteKaderAction(
  id: number,
): Promise<KaderActionResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang menghapus data kader.",
    };
  }

  try {
    const deleted = await deleteKader(id);
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Warning",
      nama_aktor_snapshot: "Bidan Desa",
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal menghapus data kader.",
    };
  }
}

export const softDeleteKaderAction = deleteKaderAction;

/**
 * Server Action Menyimpan Urutan Tampil Data Kader Secara Otomatis.
 */
export async function reorderKaderAction(
  orderedIds: unknown,
): Promise<ReorderKaderActionResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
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
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Info",
      nama_aktor_snapshot: "Bidan Desa",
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal menyimpan perubahan urutan kader.",
    };
  }
}

/**
 * Server Action Pengecekan Keunikan NIK Kader Real-Time.
 */
export async function checkNikKaderUniquenessAction(
  nik?: string | null,
  excludeKaderId?: number,
): Promise<{ isUnique: boolean; message?: string }> {
  const session = await auth();
  if (!session?.user) {
    return {
      isUnique: false,
      message: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }

  if (!nik || typeof nik !== "string" || !nik.trim()) {
    return {
      isUnique: true,
    };
  }

  const trimmed = nik.trim();
  if (trimmed.length !== 16 || !/^\d{16}$/.test(trimmed)) {
    return {
      isUnique: false,
      message: "NIK kader harus berjumlah tepat 16 digit angka.",
    };
  }

  return checkNikKaderUniqueness(trimmed, excludeKaderId);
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }

  try {
    const data = await getStrukturOrganisasiGrouped(kategori);
    return { success: true, data };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Gagal memuat data struktur organisasi.",
    };
  }
}

export async function saveStrukturOrganisasiBatchAction(
  kategori: "PKD" | "FKD",
  groupsRaw: unknown,
): Promise<SaveStrukturBatchResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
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

    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: "Bidan Desa",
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
    return {
      success: false,
      error: err instanceof Error ? err.message : "Gagal menyimpan struktur organisasi.",
    };
  }
}

export async function uploadFotoStrukturAction(
  formData: FormData,
): Promise<{ success: boolean; url?: string; error?: string }> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengunggah foto profil struktur.",
    };
  }

  try {
    const fotoFile = formData.get("foto_file") as File | null;
    if (!fotoFile || fotoFile.size === 0) {
      return { success: false, error: "Berkas foto tidak ditemukan." };
    }

    if (fotoFile.size > 1 * 1024 * 1024) {
      return { success: false, error: "Batas max file foto profil 1 MB." };
    }

    const lowerName = fotoFile.name.toLowerCase();
    if (!lowerName.endsWith(".jpg") && !lowerName.endsWith(".jpeg") && !lowerName.endsWith(".png")) {
      return { success: false, error: "Format foto profil hanya boleh .jpg atau .png." };
    }

    const arrayBuffer = await fotoFile.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const uploadedPath = await saveUploadedFotoStruktur(buffer, fotoFile.name);

    return { success: true, url: uploadedPath };
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "Gagal mengunggah foto profil.",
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengeksekusi rolling tugas.",
    };
  }

  try {
    const hasil = await eksekusiRollingTugas(rw);
    const formasiAktif = await getFormasiAktif();
    const rwLabel = rw ? (rw.toUpperCase().startsWith("RW") ? rw.toUpperCase() : `RW ${rw}`) : "";
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Success",
      nama_aktor_snapshot: "Bidan Desa",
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal menjalankan rolling tugas.",
    };
  }
}

/**
 * Server Action Penyimpanan Hasil Revisi Rolling (§3.11, §3.12).
 */
export async function simpanRevisiRollingAction(
  rawInput: unknown
): Promise<RollingActionResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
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
    await recordLogAktivitas({
      kategori_aktivitas: "Sistem",
      jenis_ikon_status: "Warning",
      nama_aktor_snapshot: "Bidan Desa",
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal menyimpan formasi revisi rolling.",
    };
  }
}

/**
 * Server Action Mengambil Daftar Kader Pengganti untuk Mode Edit (§3.6, §3.10).
 */
export async function getPilihanKaderPenggantiAction() {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }

  try {
    const data = await getPilihanKaderPengganti();
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal memuat daftar kader pengganti.",
    };
  }
}

/**
 * Server Action Ubah Sandi Akun Modul Canonical (§4.3, §4.4, §4.5, §4.6, _Global/01.md §20.1).
 */
export async function ubahSandiAction(
  rawInput: unknown,
): Promise<UbahSandiResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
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

    const result = await ubahSandi(parsed.data);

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
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Gagal memperbarui kata sandi.",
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
export async function updateBidanProfileAction(
  rawInput: unknown,
): Promise<BidanActionResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang memperbarui profil Bidan.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};

    if (rawInput instanceof FormData) {
      const formData = rawInput;
      const getField = (name: string) => {
        const val = formData.get(name);
        return val !== null ? (val as string) : undefined;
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

      const fotoFile = formData.get("foto_file") as File | null;
      if (fotoFile && fotoFile.size > 0) {
        const fileCheck = validateFotoBidanFile(fotoFile);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const arrayBuffer = await fotoFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const uploadedPath = await saveUploadedFotoBidan(buffer, fotoFile.name);
        newlyUploadedPath = uploadedPath;
        payload.foto_profil = uploadedPath;
      } else if (formData.has("foto_profil")) {
        payload.foto_profil = (formData.get("foto_profil") as string) || null;
      }
    } else if (typeof rawInput === "object" && rawInput !== null) {
      payload = { ...(rawInput as Record<string, unknown>) };
    }

    const updated = await updateBidanProfile(payload);

    return {
      success: true,
      data: updated,
    };
  } catch (error) {
    if (newlyUploadedPath) {
      await deleteUploadedFile(newlyUploadedPath);
    }
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal memperbarui data profil Bidan.",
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }
  if (session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang melakukan serah terima jabatan Bidan.",
    };
  }

  let newlyUploadedPath: string | null = null;
  try {
    let payload: Record<string, unknown> = {};

    if (rawInput instanceof FormData) {
      const formData = rawInput;
      const getField = (name: string) => {
        const val = formData.get(name);
        return val !== null ? (val as string) : undefined;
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

      const fotoFile = formData.get("foto_file") as File | null;
      if (fotoFile && fotoFile.size > 0) {
        const fileCheck = validateFotoBidanFile(fotoFile);
        if (!fileCheck.valid) {
          return {
            success: false,
            error: fileCheck.error || "Berkas foto profil tidak valid.",
          };
        }
        const arrayBuffer = await fotoFile.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);
        const uploadedPath = await saveUploadedFotoBidan(buffer, fotoFile.name);
        newlyUploadedPath = uploadedPath;
        payload.foto_profil = uploadedPath;
      }
    } else if (typeof rawInput === "object" && rawInput !== null) {
      payload = { ...(rawInput as Record<string, unknown>) };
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
    return {
      success: false,
      error:
        error instanceof Error
          ? error.message
          : "Gagal melakukan serah terima jabatan Bidan.",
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
  const session = await auth();
  if (!session?.user || session.user.module !== "Bidan") {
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }

  try {
    const data = await getFormasiAktif();
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Gagal memuat formasi aktif.",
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
  const session = await auth();
  if (!session?.user) {
    return {
      success: false,
      error: "Unauthorized: Sesi tidak valid atau belum login.",
    };
  }

  try {
    const data = await listAkunModul();
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Gagal memuat daftar akun modul.",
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
  const session = await auth();
  if (!session?.user || session.user.module !== "Bidan") {
    return {
      success: false,
      error: "Akses ditolak: Hanya modul Bidan yang berwenang mengakses profil Bidan.",
    };
  }

  try {
    const data = await getBidanProfile();
    return { success: true, data };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Gagal memuat profil bidan.",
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
  const session = await auth();
  if (!session?.user || session.user.module !== "Bidan") {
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
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Gagal memuat riwayat Bidan.",
    };
  }
}

