/**
 * Business Logic Layer — Skrining (Eligibility & Persistence)
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Mengimplementasikan:
 *   - resolveEligibilityWarga      : Menentukan form yang eligible dari derived server state.
 *   - hitungUsiaServerSide         : §7.2 Security Override — kalkulasi usia dari DB,
 *                                    bukan dari payload frontend.
 *   - cekRiwayatKesehatanJiwa      : §14.2, §14.3 — Cek atomik riwayat Form KJ tahun berjalan.
 *   - cekRiwayatSkilas             : §14.5 — Cek atomik riwayat Form SKILAS tahun berjalan.
 *   - getSesiKehamilanAktif        : §13.2 — Mengambil sesi kehamilan aktif dari siklus_reproduksi.
 *   - rekonsiliasiHasilSkrining    : §24.6 poin 11 — Retry reconciliation: memeriksa baris
 *                                    yang sudah dipersist sebelum membuat baris baru.
 *   - simpanHasilSkriningK2        : §13 — Split payload K2 + persistence atomik + idempoten.
 *   - simpanHasilSkriningK3        : §13 — Split payload K3 + persistence atomik + idempoten.
 *
 * §7.2 Security Override:
 *   Backend DILARANG KERAS mempercayai nilai usia dari frontend sebagai parameter
 *   penentu logika kondisional penyimpanan form skrining. Backend wajib mengalkulasi
 *   ulang usia secara mandiri berdasarkan tanggal_lahir warga dari database.
 *   Nilai usia hasil kalkulasi TIDAK di-INSERT atau UPDATE ke master_warga (virtual/derived).
 *
 * §13 — Split Payload:
 *   Setiap Jenis Form Skrining disimpan sebagai baris terpisah di hasil_skrining.
 *   Setiap baris mempertahankan riwayat_pendaftaran_id dan tanggal_kunjungan identik.
 *   Seluruh proses dalam satu Atomic Transaction (§24.6 poin 8).
 *
 * §13.4 — kategori_form_skrining merepresentasikan Jenis Form Skrining (bukan K2/K3).
 *
 * §14 — Aturan Form Kesehatan Jiwa:
 *   - Batas usia minimal 18 tahun (backend security override).
 *   - Frekuensi maksimal 1 kali per tahun kalender (Januari–Desember).
 *   - Pengecekan riwayat dilakukan secara atomik bersama persistence.
 *   - Hasil tahun sebelumnya tidak boleh di-carry-over sebagai hasil tahun berjalan.
 *
 * §24.6 poin 11 — Retry Reconciliation:
 *   Apabila client tidak menerima respons setelah submission, retry wajib merekonsiliasi
 *   hasil berdasarkan riwayat_pendaftaran_id, warga_id, tanggal_kunjungan, dan
 *   kategori_form_skrining. Apabila persistence sebelumnya telah berhasil, backend
 *   mengembalikan hasil yang telah tersimpan tanpa membuat baris baru atau menerapkan
 *   perubahan status antrean yang sama untuk kedua kalinya.
 *
 * §24.6 poin 9 & 10 — Persistence Interruption Recovery:
 *   Apabila proses pemeriksaan terputus sebelum submission berhasil, sistem wajib
 *   mempertahankan hasil transaksi terakhir yang berhasil dipersist. Data input yang
 *   belum dipersist tidak boleh digunakan sebagai bukti bahwa state berikutnya tercapai.
 *   Mekanisme ini ditegakkan oleh: (a) atomic transaction dengan rollback otomatis jika
 *   salah satu bagian gagal, (b) compound unique constraint yang mencegah duplikasi, dan
 *   (c) retry reconciliation yang mendeteksi persistence sebelumnya secara idempoten.
 */

import "server-only";

import prisma from "@/lib/prisma";
import { Prisma, jenis_event_antrean, status_antrean } from "@prisma/client";
import {
  getFormEligible,
  getFormYangDiizinkanUntukMeja,
  getKategoriPelayananUtama,
  type FormEligible,
  type SasaranIndividu,
  type StatusMedis,
  type StatusUsia,
} from "@/lib/skrining";
import { advanceSynchronizationVersion, getOperationalDate, formatQueueNumber } from "@/server/queue";
import { recordLogAktivitas } from "@/server/log-aktivitas";
import { hitungStatusUsia, hitungDerivedWarga, TIMEZONE_CANONICAL, getCalendarDateInJakarta } from "@/lib/usia";
import { hasDangerousObjectKey, isPlainObject } from "@/lib/security";
import { SCREENING_FORM_SECTIONS } from "@/lib/screening-form-definitions";
import { getAmbangUsia, type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { sinkronisasiDanSnapshotProfilSkrining } from "@/server/riwayat-data-awal";
import {
  splitPayloadK2Schema,
  splitPayloadK3Schema,
  type SplitPayloadK2Input,
  type SplitPayloadK3Input,
} from "@/lib/validations/skrining";
import { evaluasiKesimpulanRujukanBayiBalitaApras } from "@/lib/validations/k2-bayi-balita-apras";
import { evaluasiKesimpulanRujukanAnakRemaja } from "@/lib/validations/k2-anak-remaja";
import { evaluasiKesimpulanRujukanIbuHamil } from "@/lib/validations/k2-ibu-hamil";
import { evaluasiKesimpulanRujukanIbuNifasMenyusui } from "@/lib/validations/k2-ibu-nifas-menyusui";
import {
  evaluasiIndikatorSection3DewasaLansia,
  evaluasiIndikatorSection5DewasaLansia,
  evaluasiIndikatorSection6DewasaLansia,
  type TekananDarahKlasifikasiK3Option,
  type GulaDarahK3Option,
} from "@/lib/validations/k3-dewasa-lansia";
import { evaluasiIndikatorSection2Skilas } from "@/lib/validations/k3-skilas";
import { evaluasiIndikatorSection2Aks } from "@/lib/validations/k3-aks";
import { evaluasiKesimpulanRujukanKesehatanJiwa } from "@/lib/validations/k3-kesehatan-jiwa";


// ─── Existing Eligibility Types & Functions ───────────────────────────────────

/** Minimal server-derived resident state needed for screening resolution. */
export interface WargaUntukEligibility {
  id: number;
  jenis_kelamin: string;
  status_medis: string | null;
  usia: number;
  usia_bulan: number;
  sasaran_individu: string;
}

export interface EligibilityWarga {
  forms: FormEligible[];
  kategori_pelayanan_utama: "K2" | "K3";
  status_usia: StatusUsia;
}

/**
 * Resolves eligibility exclusively from derived server state. This boundary is
 * intentionally not given a client age field, so form access cannot be altered
 * by modifying a browser payload.
 */
export function resolveEligibilityWarga(
  warga: WargaUntukEligibility,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): EligibilityWarga {
  const statusUsia = hitungStatusUsia(warga.usia_bulan, warga.usia, aturan);
  const sasaranIndividu = warga.sasaran_individu as SasaranIndividu;
  const statusMedis = warga.status_medis as StatusMedis | null;

  return {
    forms: getFormEligible(
      {
        usia: warga.usia,
        jenis_kelamin: warga.jenis_kelamin,
        status_usia: statusUsia,
        sasaran_individu: sasaranIndividu,
        status_medis: statusMedis,
      },
      aturan,
    ),
    kategori_pelayanan_utama: getKategoriPelayananUtama(sasaranIndividu),
    status_usia: statusUsia,
  };
}

// ─── §7.2 — Server-side usia calculation (Security Override) ──────────────────

/**
 * §7.2 — Security Override: Menghitung usia warga secara server-side.
 *
 * Backend DILARANG KERAS mempercayai nilai usia dari frontend sebagai parameter
 * penentu logika kondisional penyimpanan form skrining. Backend wajib mengalkulasi
 * ulang usia secara mandiri berdasarkan tanggal_lahir warga dari database (§7.2).
 *
 * Nilai hasil kalkulasi TIDAK di-INSERT atau UPDATE ke master_warga karena
 * atribut usia, usia_bulan, dan sasaran_individu bersifat virtual/derived (§7.2).
 *
 * @param wargaId ID warga dari master_warga
 * @param tx      Prisma TransactionClient (opsional; gunakan prisma global jika tidak ada)
 * @returns Derived attributes: usia, usia_bulan, sasaran_individu
 */
export async function hitungUsiaServerSide(
  wargaId: number,
  tx?: Prisma.TransactionClient,
): Promise<{ usia: number; usia_bulan: number; sasaran_individu: string }> {
  const client = tx ?? prisma;

  const warga = await client.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      tanggal_lahir: true,
      tanggal_meninggal: true,
      status_medis: true,
      jenis_kelamin: true,
    },
  });

  const statusMedis =
    warga.status_medis === "IBU_HAMIL"
      ? "Ibu Hamil"
      : warga.status_medis === "IBU_NIFAS"
        ? "Ibu Nifas"
        : warga.status_medis === "IBU_MENYUSUI"
          ? "Ibu Menyusui"
          : (warga.status_medis as string | null);

  const jenisKelamin =
    (warga.jenis_kelamin as string) === "PEREMPUAN" || (warga.jenis_kelamin as string) === "Perempuan"
      ? "Perempuan"
      : "Laki-laki";

  // §7.2 — Kalkulasi server-side menggunakan Canonical Calendar Rule
  const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    statusMedis,
    jenisKelamin,
    aturanAktif,
  );

  return derived;
}

// ─── §14.3 — Cek riwayat Form Kesehatan Jiwa (atomik) ─────────────────────────

/**
 * §14.2, §14.3, §14.4 — Cek apakah Form Kesehatan Jiwa sudah terisi pada tahun berjalan.
 *
 * Pengecekan dilakukan terhadap tabel hasil_skrining berdasarkan:
 *   - warga_id
 *   - kategori_form_skrining = 'Form Kesehatan Jiwa'
 *   - tanggal_kunjungan dalam rentang tahun berjalan (Januari–Desember)
 *
 * §14.4 — Hasil Form KJ dari tahun sebelumnya TIDAK dianggap sebagai hasil
 * tahun berjalan. Carry-over dilarang.
 *
 * §14.3 — Fungsi ini WAJIB dipanggil dalam transaksi yang sama dengan proses
 * persistence agar pengecekan dan penyimpanan berjalan secara atomik, sehingga
 * untuk warga_id dan tahun pemeriksaan yang sama tidak dapat tersimpan lebih dari
 * satu hasil Form Kesehatan Jiwa.
 *
 * @param wargaId       ID warga
 * @param tahunBerjalan Tahun kalender saat ini (YYYY, integer)
 * @param tx            Prisma TransactionClient (wajib untuk atomisitas)
 * @returns true jika sudah pernah diisi tahun berjalan
 */
export async function cekRiwayatKesehatanJiwa(
  wargaId: number,
  tahunBerjalan: number,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  // Rentang Januari–Desember tahun berjalan (UTC)
  const awalTahun = new Date(Date.UTC(tahunBerjalan, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(tahunBerjalan + 1, 0, 1));

  const hasil = await tx.hasil_skrining.findFirst({
    where: {
      warga_id: wargaId,
      // §13.4, §6.1 — kategori_form_skrining merupakan Jenis Form Skrining
      kategori_form_skrining: "Form Kesehatan Jiwa",
      tanggal_kunjungan: {
        gte: awalTahun,
        lt: awalTahunBerikutnya,
      },
    },
    select: { id: true },
  });

  return hasil !== null;
}

// ─── §14.5 — Cek riwayat Form SKILAS (atomik) ────────────────────────────────

/**
 * §14.5 — Cek apakah Form SKILAS sudah terisi pada tahun berjalan.
 *
 * Form SKILAS hanya dapat diproses 1 kali dalam satu tahun berjalan.
 * Hasil dari periode/tahun sebelumnya tidak boleh di-carry-over sebagai
 * pengganti pengisian pada periode laporan yang sedang berjalan (§14.5).
 *
 * §14.5 — Fungsi ini WAJIB dipanggil dalam transaksi yang sama dengan
 * persistence untuk atomisitas (§23.2 invariant).
 *
 * @param wargaId       ID warga
 * @param tahunBerjalan Tahun kalender saat ini (YYYY, integer)
 * @param tx            Prisma TransactionClient (wajib untuk atomisitas)
 * @returns true jika sudah pernah diisi tahun berjalan
 */
export async function cekRiwayatSkilas(
  wargaId: number,
  tahunBerjalan: number,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const awalTahun = new Date(Date.UTC(tahunBerjalan, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(tahunBerjalan + 1, 0, 1));

  const hasil = await tx.hasil_skrining.findFirst({
    where: {
      warga_id: wargaId,
      kategori_form_skrining: "Form SKILAS",
      tanggal_kunjungan: {
        gte: awalTahun,
        lt: awalTahunBerikutnya,
      },
    },
    select: { id: true },
  });

  return hasil !== null;
}

/**
 * §14 — Pengecekan Riwayat Pengisian Form AKS pada Tahun Berjalan.
 *
 * Form AKS merupakan Form Skrining Tahunan pada Kategori Pelayanan Skrining K3
 * untuk Sasaran Lansia (usia ≥ 60 tahun).
 * Frekuensi maksimal 1 kali dalam satu tahun kalender (Januari–Desember).
 *
 * @param wargaId       ID warga
 * @param tahunBerjalan Tahun kalender saat ini (YYYY, integer)
 * @param tx            Prisma TransactionClient (wajib untuk atomisitas)
 * @returns true jika sudah pernah diisi tahun berjalan
 */
export async function cekRiwayatAks(
  wargaId: number,
  tahunBerjalan: number,
  tx: Prisma.TransactionClient,
): Promise<boolean> {
  const awalTahun = new Date(Date.UTC(tahunBerjalan, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(tahunBerjalan + 1, 0, 1));

  const hasil = await tx.hasil_skrining.findFirst({
    where: {
      warga_id: wargaId,
      kategori_form_skrining: "Form AKS",
      tanggal_kunjungan: {
        gte: awalTahun,
        lt: awalTahunBerikutnya,
      },
    },
    select: { id: true },
  });

  return hasil !== null;
}

// ─── §24.6 poin 11 — Retry Reconciliation ───────────────────────────────────

/**
 * §24.6 poin 11 — Retry Reconciliation: Memeriksa apakah baris hasil skrining
 * sudah berhasil dipersist pada submission sebelumnya.
 *
 * Apabila client tidak menerima respons setelah submission, retry wajib terlebih
 * dahulu merekonsiliasi hasil berdasarkan:
 *   - riwayat_pendaftaran_id
 *   - warga_id
 *   - tanggal_kunjungan
 *   - kategori_form_skrining (array dari seluruh Jenis Form Skrining yang dikirim)
 *
 * Apabila persistence sebelumnya telah berhasil untuk seluruh form yang dikirim:
 *   - Backend mengembalikan `{ sudahTersimpan: true, baris_disimpan: number }`.
 *   - Backend TIDAK membuat baris baru.
 *   - Backend TIDAK menerapkan perubahan status antrean yang sama untuk kedua kalinya.
 *
 * Apabila belum ada persistence sebelumnya:
 *   - Mengembalikan `{ sudahTersimpan: false, baris_disimpan: 0 }`.
 *   - Proses simpan normal dilanjutkan.
 *
 * WAJIB dipanggil dalam transaksi yang sama dengan persistence (§24.6 poin 11).
 *
 * @param wargaId             ID warga
 * @param riwayatPendaftaranId ID riwayat pendaftaran
 * @param tanggalKunjungan    Tanggal kunjungan (Date UTC)
 * @param kategoriForms       Array Jenis Form Skrining yang dikirim pada submission ini
 * @param tx                  Prisma TransactionClient
 * @returns { sudahTersimpan, baris_disimpan }
 */
export async function rekonsiliasiHasilSkrining(
  wargaId: number,
  riwayatPendaftaranId: number,
  tanggalKunjungan: Date,
  kategoriForms: string[],
  tx: Prisma.TransactionClient,
): Promise<{ sudahTersimpan: boolean; baris_disimpan: number }> {
  if (kategoriForms.length === 0) {
    return { sudahTersimpan: false, baris_disimpan: 0 };
  }

  // Cek apakah seluruh baris form yang dikirim sudah tersimpan
  const barisTersimpan = await tx.hasil_skrining.findMany({
    where: {
      warga_id: wargaId,
      tanggal_kunjungan: tanggalKunjungan,
      kategori_form_skrining: { in: kategoriForms },
    },
    select: {
      id: true,
      kategori_form_skrining: true,
      riwayat_pendaftaran_id: true,
    },
  });

  if (barisTersimpan.length === 0) {
    // Tidak ada persistence sebelumnya — proses simpan normal
    return { sudahTersimpan: false, baris_disimpan: 0 };
  }

  // Verifikasi bahwa baris yang ditemukan milik riwayat_pendaftaran yang sama.
  // Ini mencegah false-positive jika warga mengunjungi dua kali pada tanggal
  // yang sama dengan registration berbeda (seharusnya tidak terjadi karena
  // compound unique constraint, namun wajib diverifikasi untuk keamanan).
  const barisValid = barisTersimpan.filter(
    (b) => b.riwayat_pendaftaran_id === riwayatPendaftaranId,
  );

  if (barisValid.length === 0) {
    // Ada baris tersimpan, tetapi dari riwayat_pendaftaran berbeda.
    // Ini seharusnya tidak terjadi akibat compound unique constraint,
    // namun apabila terjadi, lempar error agar tidak terjadi overwrite.
    throw new Error(
      "Konflik riwayat pendaftaran: baris hasil skrining sudah tersimpan " +
      "untuk tanggal dan form yang sama tetapi dengan riwayat pendaftaran berbeda.",
    );
  }

  // Seluruh form yang dikirim sudah tersimpan — kembalikan hasil rekonsiliasi
  const semuaFormTersimpan = kategoriForms.every((k) =>
    barisValid.some((b) => b.kategori_form_skrining === k),
  );

  return {
    sudahTersimpan: semuaFormTersimpan,
    baris_disimpan: barisValid.length,
  };
}

// ─── §13.2 — Ambil sesi kehamilan aktif ──────────────────────────────────────

/**
 * §13.2 — Mengambil ID sesi kehamilan aktif (is_active = TRUE) untuk warga.
 *
 * Wajib dipanggil dalam transaksi yang sama dengan persistence untuk memastikan
 * referensi sesi_kehamilan_id adalah sesi yang benar-benar aktif pada saat
 * pemeriksaan, bukan sesi reproduksi dari periode sebelumnya (§13.2 doc sumber baris 896).
 *
 * @param wargaId ID warga
 * @param tx      Prisma TransactionClient
 * @returns UUID sesi kehamilan aktif, atau null jika tidak ada sesi aktif
 */
async function getSesiKehamilanAktif(
  wargaId: number,
  tx: Prisma.TransactionClient,
): Promise<string | null> {
  const sesi = await tx.siklus_reproduksi.findFirst({
    where: {
      warga_id: wargaId,
      is_active: true,
    },
    select: { id_sesi_kehamilan: true },
  });

  return sesi?.id_sesi_kehamilan ?? null;
}

// ─── §13 — Split Payload & Persistence K2 ────────────────────────────────────

/**
 * §13, §14 — Menyimpan hasil skrining K2 dengan split payload atomik.
 *
 * Apabila form skrining K2 disubmit bersamaan dengan isian Kesehatan Jiwa
 * (shared component), sistem melakukan split payload dan menyimpan sebagai
 * baris-baris terpisah di hasil_skrining (§13.1).
 *
 * §13.2 — Setiap baris split mempertahankan riwayat_pendaftaran_id dan
 * tanggal_kunjungan yang identik.
 *
 * §13.2 — Untuk sasaran dengan Status Medis (Ibu Hamil, Ibu Nifas, Ibu Menyusui),
 * sesi_kehamilan_id wajib diisi dari sesi aktif siklus_reproduksi.
 * Kewajiban ini berlaku pula untuk baris Form Kesehatan Jiwa ketika Form KJ
 * digunakan sebagai shared component K2 untuk sasaran Status Medis (§13 baris 891, 895).
 *
 * §13.4 — kategori_form_skrining menggunakan Jenis Form Skrining, bukan K2/K3.
 *
 * §24.6 poin 11 — Idempoten / Retry Reconciliation:
 *   Sebelum persistence, fungsi ini merekonsiliasi hasil berdasarkan compound key
 *   (warga_id + tanggal_kunjungan + kategori_form_skrining). Apabila seluruh baris
 *   sudah tersimpan dari submission sebelumnya dengan riwayat_pendaftaran_id yang
 *   sama, fungsi mengembalikan hasil rekonsiliasi tanpa membuat baris baru.
 *
 * §14.1 — Backend memvalidasi usia server-side ≥ 18 sebelum menyimpan Form KJ.
 * §14.2 — Backend memvalidasi frekuensi Form KJ maksimal 1 kali per tahun.
 * §14.3 — Pengecekan riwayat Form KJ dilakukan atomik bersama persistence.
 *
 * §24.6 poin 8 — Seluruh proses dalam satu Atomic Transaction; apabila salah satu
 * bagian gagal, seluruh perubahan di-rollback.
 *
 * §24.6 poin 9 & 10 — Persistence Interruption Recovery:
 *   Rollback otomatis oleh Prisma transaction menjamin bahwa apabila proses terputus
 *   sebelum commit berhasil, tidak ada data parsial yang tersimpan. Status antrean
 *   ditentukan oleh last persisted state, bukan oleh data input yang belum berhasil.
 */
export interface SimpanHasilSkriningK2Options {
  queueId?: string;
  skipAnnualFollowUp?: boolean;
  skippedAnnualForms?: string[];
  isLastAnnualForm?: boolean;
  pencatatKaderId?: number | null;
  pencatatNamaSnapshot?: string | null;
}

export interface SimpanHasilSkriningK2Result {
  baris_disimpan: number;
  rekonsiliasi?: boolean;
  statusAntrean?: string;
  requiresAnnualFollowUp?: boolean;
  followUpForm?: string;
  pendingAnnualForms?: string[];
}

/**
 * §3.4 — Menurunkan tanggal_kunjungan dari riwayat_pendaftaran.waktu_daftar
 * menggunakan timezone resmi aplikasi (Asia/Jakarta).
 */
export function deriveTanggalKunjungan(waktuDaftar: Date): Date {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE_CANONICAL,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(waktuDaftar);
  const year = parts.find((p) => p.type === "year")!.value;
  const month = parts.find((p) => p.type === "month")!.value;
  const day = parts.find((p) => p.type === "day")!.value;
  return new Date(`${year}-${month}-${day}T00:00:00.000Z`);
}

const ALLOWED_ANNUAL_FORMS_K2 = new Set(["Form Kesehatan Jiwa"]);
const ALLOWED_ANNUAL_FORMS_K3 = new Set([
  "Form Kesehatan Jiwa",
  "Form SKILAS",
  "Form AKS",
]);

function normalizeValidatedSkippedAnnualForms(
  rawForms: string[] | undefined,
  allowedSet: ReadonlySet<string>,
): Set<string> {
  const result = new Set<string>();
  if (!Array.isArray(rawForms)) return result;
  for (const item of rawForms.slice(0, 10)) {
    if (typeof item === "string" && allowedSet.has(item)) {
      result.add(item);
    }
  }
  return result;
}

const COMPUTED_EDIT_METADATA_KEYS: Record<string, readonly string[]> = {
  "Form Kesehatan Jiwa": ["skor", "label_skor", "jawaban_pertanyaan"],
  "Form Dewasa/Lansia": ["imt", "imt_klasifikasi", "skor_puma", "puma_kategori"],
  "Form AKS": ["total_skor", "tingkat_ketergantungan"],
  "Form Ibu Hamil": ["kek"],
  "Form Ibu Nifas/Menyusui": ["kek"],
  "Form Anak/Remaja": ["imt", "klasifikasi_imt"],
};

function getAllowedEditableKeys(kategoriForm: string): Set<string> {
  const allowed = new Set<string>();
  const sections = SCREENING_FORM_SECTIONS[kategoriForm];
  if (sections) {
    for (const sec of sections) {
      for (const field of sec.fields) {
        if (!field.disabled && !field.readOnly) {
          allowed.add(field.key);
          if (field.aliasKeys) {
            for (const alias of field.aliasKeys) {
              allowed.add(alias);
            }
          }
        }
      }
    }
  }
  const extra = COMPUTED_EDIT_METADATA_KEYS[kategoriForm];
  if (extra) {
    for (const k of extra) allowed.add(k);
  }
  // Juga izinkan field kontak opsional non-locked bila dikirim saat edit
  allowed.add("no_hp");
  return allowed;
}

function sanitizeUpdatedFields(
  kategoriForm: string,
  updatedFields: Record<string, unknown>,
  lockedKeys: readonly string[],
): Record<string, unknown> {
  if (!isPlainObject(updatedFields)) {
    throw new Error("Payload pembaruan hasil skrining harus berupa objek.");
  }
  if (hasDangerousObjectKey(updatedFields)) {
    throw new Error("Payload pembaruan mengandung kunci yang tidak diizinkan.");
  }
  const allowedKeys = getAllowedEditableKeys(kategoriForm);
  const lockedSet = new Set(lockedKeys);
  const sanitized: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(updatedFields)) {
    if (lockedSet.has(key)) continue;
    if (!allowedKeys.has(key)) continue;
    sanitized[key] = value;
  }
  return sanitized;
}

function resolveHasilSkriningOriginCluster(record: {
  kategori_form_skrining: string;
  sesi_kehamilan_id: string | null;
  riwayat_pendaftaran?: {
    sasaran_saat_daftar?: string | null;
    hasil_skrining?: Array<{ kategori_form_skrining: string }>;
    antrean?: { kategori?: string | null } | null;
  } | null;
}): "KLUSTER_2" | "KLUSTER_3" {
  if (K2_PRIMARY_FORMS.includes(record.kategori_form_skrining as (typeof K2_PRIMARY_FORMS)[number])) {
    return "KLUSTER_2";
  }
  if (
    record.kategori_form_skrining === "Form Dewasa/Lansia" ||
    record.kategori_form_skrining === "Form SKILAS" ||
    record.kategori_form_skrining === "Form AKS"
  ) {
    return "KLUSTER_3";
  }
  const siblings = record.riwayat_pendaftaran?.hasil_skrining ?? [];
  if (
    siblings.some((s) =>
      K2_PRIMARY_FORMS.includes(s.kategori_form_skrining as (typeof K2_PRIMARY_FORMS)[number]),
    )
  ) {
    return "KLUSTER_2";
  }
  if (
    siblings.some(
      (s) =>
        s.kategori_form_skrining === "Form Dewasa/Lansia" ||
        s.kategori_form_skrining === "Form SKILAS" ||
        s.kategori_form_skrining === "Form AKS",
    )
  ) {
    return "KLUSTER_3";
  }
  if (record.sesi_kehamilan_id !== null) {
    return "KLUSTER_2";
  }
  if (record.riwayat_pendaftaran?.antrean?.kategori === "KLUSTER_2") {
    return "KLUSTER_2";
  }
  if (record.riwayat_pendaftaran?.antrean?.kategori === "KLUSTER_3") {
    return "KLUSTER_3";
  }
  const sasaran = record.riwayat_pendaftaran?.sasaran_saat_daftar ?? "";
  if (
    sasaran === "Ibu Hamil" ||
    sasaran === "Ibu Nifas" ||
    sasaran === "Ibu Menyusui" ||
    sasaran === "Bayi" ||
    sasaran === "Balita" ||
    sasaran === "Apras" ||
    sasaran === "Anak" ||
    sasaran === "Remaja"
  ) {
    return "KLUSTER_2";
  }
  return "KLUSTER_3";
}

export async function simpanHasilSkriningK2(
  payload: SplitPayloadK2Input,
  options?: SimpanHasilSkriningK2Options,
): Promise<SimpanHasilSkriningK2Result> {
  // Validasi Zod frontend schema (§7.1/§7.2 representation layer + §14.6)
  const validated = splitPayloadK2Schema.parse(payload);

  return prisma.$transaction(async (tx) => {
    const { payload_utama, payload_kesehatan_jiwa } = validated;

    // §3.3 & §3.4 — Validasi riwayat_pendaftaran dan derive tanggal_kunjungan dari waktu_daftar
    const riwayatPendaftaran = await tx.riwayat_pendaftaran.findUniqueOrThrow({
      where: { id: payload_utama.riwayat_pendaftaran_id },
      select: {
        id: true,
        warga_id: true,
        waktu_daftar: true,
        waktu_diperiksa: true,
      },
    });

    if (riwayatPendaftaran.warga_id !== payload_utama.warga_id) {
      throw new Error("Data warga tidak sesuai dengan riwayat pendaftaran.");
    }

    const tanggalKunjungan = deriveTanggalKunjungan(riwayatPendaftaran.waktu_daftar);
    const tahunBerjalan = getCalendarDateInJakarta(tanggalKunjungan).year;

    // §24.6 poin 11 — Retry Reconciliation: Cek apakah submission ini sudah dipersist
    // sebelumnya. Jika ya, kembalikan hasil rekonsiliasi tanpa membuat baris baru.
    const kategoriForms = [payload_utama.kategori_form_skrining];
    if (payload_kesehatan_jiwa != null && !options?.skipAnnualFollowUp) {
      kategoriForms.push("Form Kesehatan Jiwa");
    }
    const rekonsiliasi = await rekonsiliasiHasilSkrining(
      payload_utama.warga_id,
      payload_utama.riwayat_pendaftaran_id,
      tanggalKunjungan,
      kategoriForms,
      tx,
    );
    if (rekonsiliasi.sudahTersimpan) {
      // Persistence baris utama sudah berhasil pada submission sebelumnya.
      // Jika antrean masih aktif dan caller meminta skipAnnualFollowUp:
      let finalStatus = "SELESAI";
      const antreanAktif = await tx.antrean.findFirst({
        where: {
          ...(options?.queueId
            ? { id: options.queueId }
            : { riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id }),
          kategori: "KLUSTER_2",
        },
      });

      if (
        antreanAktif &&
        (antreanAktif.status === status_antrean.DIPANGGIL ||
          antreanAktif.status === status_antrean.SEDANG_DIPERIKSA)
      ) {
        if (options?.skipAnnualFollowUp) {
          const now = new Date();
          const version = await advanceSynchronizationVersion(tx, antreanAktif.tanggal_operasional, {
            category: antreanAktif.kategori,
            queueId: antreanAktif.id,
            type: jenis_event_antrean.SELESAI,
          });

          await tx.antrean.update({
            where: { id: antreanAktif.id },
            data: {
              status: status_antrean.SELESAI,
              versi_sinkronisasi: version,
            },
          });

          await tx.riwayat_pendaftaran.update({
            where: { id: payload_utama.riwayat_pendaftaran_id },
            data: {
              status_antrean: status_antrean.SELESAI,
              waktu_selesai: now,
            },
          });
          finalStatus = "SELESAI";
        } else {
          finalStatus = antreanAktif.status;
        }
      }

      let requiresAnnualFollowUpRec = false;
      const pendingRec: string[] = [];
      if (!options?.skipAnnualFollowUp && !options?.isLastAnnualForm) {
        const derivedWarga = await hitungUsiaServerSide(payload_utama.warga_id, tx);
        const masterWarga = await tx.master_warga.findUnique({
          where: { id: payload_utama.warga_id },
          select: { jenis_kelamin: true, status_medis: true },
        });
        const jenisKelamin =
          (masterWarga?.jenis_kelamin as string) === "PEREMPUAN" || (masterWarga?.jenis_kelamin as string) === "Perempuan"
            ? "Perempuan"
            : "Laki-laki";
        const statusMedis =
          masterWarga?.status_medis === "IBU_HAMIL"
            ? "Ibu Hamil"
            : masterWarga?.status_medis === "IBU_NIFAS"
              ? "Ibu Nifas"
              : masterWarga?.status_medis === "IBU_MENYUSUI"
                ? "Ibu Menyusui"
                : (masterWarga?.status_medis as StatusMedis | null);
        const aturanAktifRec = await getAturanStatusUsiaAktif({ db: tx });
        const formsEligible = getFormYangDiizinkanUntukMeja(
          "KLUSTER_2",
          {
            usia: derivedWarga.usia,
            jenis_kelamin: jenisKelamin,
            status_usia: hitungStatusUsia(derivedWarga.usia_bulan, derivedWarga.usia, aturanAktifRec),
            sasaran_individu: derivedWarga.sasaran_individu as SasaranIndividu,
            status_medis: statusMedis,
          },
          aturanAktifRec,
        );
        const isKjEligible = formsEligible.some((f) => f.jenis_form === "Form Kesehatan Jiwa");
        const kjSudahTerisi = isKjEligible ? await cekRiwayatKesehatanJiwa(payload_utama.warga_id, tahunBerjalan, tx) : true;
        const skippedSet = normalizeValidatedSkippedAnnualForms(
          options?.skippedAnnualForms,
          ALLOWED_ANNUAL_FORMS_K2,
        );
        if (isKjEligible && !kjSudahTerisi && !skippedSet.has("Form Kesehatan Jiwa")) {
          pendingRec.push("Form Kesehatan Jiwa");
        }
        requiresAnnualFollowUpRec = pendingRec.length > 0;
      }

      return {
        baris_disimpan: rekonsiliasi.baris_disimpan,
        rekonsiliasi: true,
        statusAntrean: requiresAnnualFollowUpRec ? "SEDANG_DIPERIKSA" : finalStatus,
        requiresAnnualFollowUp: requiresAnnualFollowUpRec,
        followUpForm: requiresAnnualFollowUpRec ? "Form Kesehatan Jiwa" : undefined,
        pendingAnnualForms: pendingRec,
      };
    }

    // §11.3 butir 3, §11.2, §11.2.2 — Validasi Otoritas Meja Kluster 2
    const K2_ALLOWED_PRIMARY_FORMS = [
      "Form Bayi/Balita/Apras",
      "Form Anak/Remaja",
      "Form Ibu Hamil",
      "Form Ibu Nifas/Menyusui",
    ];
    if (!K2_ALLOWED_PRIMARY_FORMS.includes(payload_utama.kategori_form_skrining)) {
      throw new Error("Meja Kluster 2 tidak berwenang memproses form skrining ini.");
    }

    // §7.2 & §11.3 butir 1 — Security Override: Kalkulasi usia server-side dari tanggal_lahir DB
    // Nilai usia dari frontend (usia_frontend) TIDAK digunakan untuk logika penyimpanan.
    const derivedWarga = await hitungUsiaServerSide(payload_utama.warga_id, tx);
    const usiaServerSide = derivedWarga.usia;

    // §11.3 butir 2 — Validasi Eligibility
    const masterWarga = await tx.master_warga.findUniqueOrThrow({
      where: { id: payload_utama.warga_id },
      select: {
        jenis_kelamin: true,
        status_medis: true,
      },
    });
    const jenisKelamin =
      (masterWarga.jenis_kelamin as string) === "PEREMPUAN" || (masterWarga.jenis_kelamin as string) === "Perempuan"
        ? "Perempuan"
        : "Laki-laki";
    const statusMedis =
      masterWarga.status_medis === "IBU_HAMIL"
        ? "Ibu Hamil"
        : masterWarga.status_medis === "IBU_NIFAS"
          ? "Ibu Nifas"
          : masterWarga.status_medis === "IBU_MENYUSUI"
            ? "Ibu Menyusui"
            : (masterWarga.status_medis as StatusMedis | null);

    const aturanAktifK2 = await getAturanStatusUsiaAktif({ db: tx });
    const statusUsia = hitungStatusUsia(derivedWarga.usia_bulan, derivedWarga.usia, aturanAktifK2);
    const formsEligible = getFormYangDiizinkanUntukMeja(
      "KLUSTER_2",
      {
        usia: derivedWarga.usia,
        jenis_kelamin: jenisKelamin,
        status_usia: statusUsia,
        sasaran_individu: derivedWarga.sasaran_individu as SasaranIndividu,
        status_medis: statusMedis,
      },
      aturanAktifK2,
    );
    if (!formsEligible.some((f) => f.jenis_form === payload_utama.kategori_form_skrining)) {
      throw new Error("Sasaran tidak memenuhi syarat (eligibility) untuk form skrining ini.");
    }

    // §13.2 — Tentukan apakah sasaran memiliki Status Medis
    const sasaranIndividu = derivedWarga.sasaran_individu;
    const isStatusMedisSasaran =
      sasaranIndividu === "Ibu Hamil" ||
      sasaranIndividu === "Ibu Nifas" ||
      sasaranIndividu === "Ibu Menyusui";

    // §13.2 & §3.5 — Ambil sesi kehamilan aktif apabila sasaran berbasis Status Medis.
    // Mekanisme pemulihan mandiri (self-healing): jika tidak ditemukan sesi aktif (misalnya data historis),
    // buatkan siklus_reproduksi aktif baru secara otomatis sebelum menyimpan hasil_skrining.
    let sesiKehamilanId: string | null = null;
    if (isStatusMedisSasaran) {
      sesiKehamilanId = await getSesiKehamilanAktif(payload_utama.warga_id, tx);
      if (!sesiKehamilanId) {
        const siklusBaru = await tx.siklus_reproduksi.create({
          data: {
            warga_id: payload_utama.warga_id,
            is_active: true,
          },
        });
        sesiKehamilanId = siklusBaru.id_sesi_kehamilan;
      }
    }

    // ─── Simpan baris utama Form K2 ──────────────────────────────────────────

    // §3.8 & §3.9 — Server-side enforcement kesimpulan_rujukan & indikator_tbc_positif untuk seluruh Form K2
    let kesimpulanRujukan = payload_utama.kesimpulan_rujukan;
    let indikatorTbcPositif = payload_utama.indikator_tbc_positif ?? false;
    const pj = (payload_utama.payload_jawaban ?? {}) as Record<string, unknown>;

    if (payload_utama.kategori_form_skrining === "Form Bayi/Balita/Apras") {
      const evalResult = evaluasiKesimpulanRujukanBayiBalitaApras(pj);
      kesimpulanRujukan = evalResult.kesimpulanRujukan;
      indikatorTbcPositif = evalResult.indikatorTbcPositif;
    } else if (payload_utama.kategori_form_skrining === "Form Anak/Remaja") {
      const evalResult = evaluasiKesimpulanRujukanAnakRemaja(pj);
      kesimpulanRujukan = evalResult.kesimpulanRujukan;
      indikatorTbcPositif = evalResult.indikatorTbcPositif;
    } else if (payload_utama.kategori_form_skrining === "Form Ibu Hamil") {
      const evalResult = evaluasiKesimpulanRujukanIbuHamil(pj);
      kesimpulanRujukan = evalResult.kesimpulanRujukan;
      indikatorTbcPositif = evalResult.indikatorTbcPositif;
    } else if (payload_utama.kategori_form_skrining === "Form Ibu Nifas/Menyusui") {
      const evalResult = evaluasiKesimpulanRujukanIbuNifasMenyusui(pj);
      kesimpulanRujukan = evalResult.kesimpulanRujukan;
      indikatorTbcPositif = evalResult.indikatorTbcPositif;
    }

    // §16.4 — Snapshot usia / usia_bulan pada payload_jawaban
    const payloadJawabanSnapshotted: Record<string, unknown> = {
      ...pj,
      ...(payload_utama.kategori_form_skrining === "Form Bayi/Balita/Apras"
        ? {
          usia_bulan: derivedWarga.usia_bulan,
          usia: derivedWarga.usia,
        }
        : {
          usia: usiaServerSide,
        }),
    };

    const existingUtama = await tx.hasil_skrining.findUnique({
      where: {
        warga_id_tanggal_kunjungan_kategori_form_skrining: {
          warga_id: payload_utama.warga_id,
          tanggal_kunjungan: tanggalKunjungan,
          kategori_form_skrining: payload_utama.kategori_form_skrining,
        },
      },
    });

    let baris = 0;
    if (!existingUtama) {
      const payloadUtamaTersinkron = await sinkronisasiDanSnapshotProfilSkrining(tx, {
        wargaId: payload_utama.warga_id,
        kategoriForm: payload_utama.kategori_form_skrining,
        payloadJawaban: payloadJawabanSnapshotted,
        pencatatKaderId: options?.pencatatKaderId ?? null,
        pencatatNamaSnapshot: options?.pencatatNamaSnapshot ?? null,
        modul: "Meja Kluster 2",
      });

      await tx.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id,
          warga_id: payload_utama.warga_id,
          tanggal_kunjungan: tanggalKunjungan,
          kategori_form_skrining: payload_utama.kategori_form_skrining,
          payload_jawaban: payloadUtamaTersinkron as Prisma.InputJsonValue,
          kesimpulan_rujukan: kesimpulanRujukan,
          indikator_tbc_positif: indikatorTbcPositif,
          sesi_kehamilan_id: sesiKehamilanId,
          pencatat_kader_id: options?.pencatatKaderId ?? null,
          pencatat_nama_snapshot: options?.pencatatNamaSnapshot?.trim().slice(0, 100) || null,
        },
      });
      baris++;
    } else {
      baris++;
    }

    // ─── §K2_Ibu_Hamil.md §Section 1 — Populasi Siklus Reproduksi (Kunjungan Pertama) ─
    if (
      payload_utama.kategori_form_skrining === "Form Ibu Hamil" &&
      sesiKehamilanId != null
    ) {
      const sesiAktif = await tx.siklus_reproduksi.findFirst({
        where: { id_sesi_kehamilan: sesiKehamilanId },
        select: { tanggal_kunjungan_pertama: true },
      });

      if (sesiAktif && sesiAktif.tanggal_kunjungan_pertama === null) {
        const payloadJawaban = payload_utama.payload_jawaban as Record<string, unknown>;
        const rawUk = payloadJawaban["usia_kehamilan"];
        const usiaKehamilanAwal =
          typeof rawUk === "number" && !isNaN(rawUk)
            ? rawUk
            : typeof rawUk === "string" && !isNaN(parseInt(rawUk, 10))
              ? parseInt(rawUk, 10)
              : null;

        await tx.siklus_reproduksi.update({
          where: { id_sesi_kehamilan: sesiKehamilanId },
          data: {
            tanggal_kunjungan_pertama: tanggalKunjungan,
            ...(usiaKehamilanAwal != null
              ? { usia_kehamilan_awal: usiaKehamilanAwal }
              : {}),
          },
        });
      }
    }

    // ─── §13 Split — Form Kesehatan Jiwa (shared component K2) ───────────────
    if (payload_kesehatan_jiwa != null && !options?.skipAnnualFollowUp) {
      const ambangK2 = getAmbangUsia(aturanAktifK2);
      const isKjAllowedK2 = formsEligible.some(
        (f) => f.jenis_form === "Form Kesehatan Jiwa",
      );
      // §14.1 — Backend security: validasi usia server-side terhadap ambang dinamis aktif
      if (usiaServerSide < ambangK2.dewasaMinTahun || !isKjAllowedK2) {
        throw new Error(
          `Form Kesehatan Jiwa tidak dapat diisi untuk sasaran berusia di bawah ${ambangK2.dewasaMinTahun} tahun.`,
        );
      }

      // §14.2, §14.3 — Cek atomik riwayat Form KJ tahun berjalan
      const sudahTerisi = await cekRiwayatKesehatanJiwa(
        payload_utama.warga_id,
        tahunBerjalan,
        tx,
      );

      if (sudahTerisi) {
        throw new Error(
          "Form Kesehatan Jiwa sudah pernah diisi pada tahun berjalan (Januari–Desember). " +
          "Tidak dapat disimpan lebih dari satu kali dalam satu tahun.",
        );
      }

      const sesiKjId = isStatusMedisSasaran ? sesiKehamilanId : null;
      const pjKj = (payload_kesehatan_jiwa.payload_jawaban ?? {}) as Record<string, unknown>;
      const payloadJawabanKjSnapshotted: Record<string, unknown> = {
        ...pjKj,
        usia: usiaServerSide,
      };

      // §3.8 — Server-side evaluation kesimpulan_rujukan Form Kesehatan Jiwa
      const evalKj = evaluasiKesimpulanRujukanKesehatanJiwa(pjKj);

      await tx.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id,
          warga_id: payload_utama.warga_id,
          tanggal_kunjungan: tanggalKunjungan,
          kategori_form_skrining: "Form Kesehatan Jiwa",
          payload_jawaban: payloadJawabanKjSnapshotted as Prisma.InputJsonValue,
          kesimpulan_rujukan: evalKj.kesimpulanRujukan,
          indikator_tbc_positif: false,
          sesi_kehamilan_id: sesiKjId,
          pencatat_kader_id: options?.pencatatKaderId ?? null,
          pencatat_nama_snapshot: options?.pencatatNamaSnapshot?.trim().slice(0, 100) || null,
        },
      });

      baris++;
    }

    // ─── §11.4 — Pemeriksaan Riwayat Skrining Tahunan ────────────────────────
    const isKjEligible = formsEligible.some((f) => f.jenis_form === "Form Kesehatan Jiwa");
    const kjSudahTerisi = isKjEligible
      ? await cekRiwayatKesehatanJiwa(payload_utama.warga_id, tahunBerjalan, tx)
      : true;
    const skippedSet = normalizeValidatedSkippedAnnualForms(
      options?.skippedAnnualForms,
      ALLOWED_ANNUAL_FORMS_K2,
    );
    const pendingAnnualForms: string[] = [];
    if (isKjEligible && !kjSudahTerisi && !skippedSet.has("Form Kesehatan Jiwa")) {
      pendingAnnualForms.push("Form Kesehatan Jiwa");
    }

    const requiresAnnualFollowUp =
      !options?.isLastAnnualForm &&
      pendingAnnualForms.length > 0 &&
      payload_kesehatan_jiwa == null &&
      !options?.skipAnnualFollowUp;

    // ─── §11.5, §15.1 butir 6, §24.6 butir 8 — Transisi Status Antrean Selesai ─
    if (!requiresAnnualFollowUp) {
      const antreanAktif = await tx.antrean.findFirst({
        where: {
          ...(options?.queueId
            ? { id: options.queueId }
            : { riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id }),
          kategori: "KLUSTER_2",
        },
      });

      if (
        antreanAktif &&
        (antreanAktif.status === status_antrean.DIPANGGIL ||
          antreanAktif.status === status_antrean.SEDANG_DIPERIKSA)
      ) {
        const now = new Date();
        const version = await advanceSynchronizationVersion(tx, antreanAktif.tanggal_operasional, {
          category: antreanAktif.kategori,
          queueId: antreanAktif.id,
          type: jenis_event_antrean.SELESAI,
        });

        await tx.antrean.update({
          where: { id: antreanAktif.id },
          data: {
            status: status_antrean.SELESAI,
            versi_sinkronisasi: version,
          },
        });

        await tx.riwayat_pendaftaran.update({
          where: { id: payload_utama.riwayat_pendaftaran_id },
          data: {
            status_antrean: status_antrean.SELESAI,
            waktu_selesai: now,
          },
        });
      }
    } else {
      const antreanAktif = await tx.antrean.findFirst({
        where: {
          ...(options?.queueId
            ? { id: options.queueId }
            : { riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id }),
          kategori: "KLUSTER_2",
        },
      });

      if (antreanAktif && antreanAktif.status === status_antrean.DIPANGGIL) {
        const now = new Date();
        const version = await advanceSynchronizationVersion(tx, antreanAktif.tanggal_operasional, {
          category: antreanAktif.kategori,
          queueId: antreanAktif.id,
          type: jenis_event_antrean.STATUS_BERUBAH,
        });

        await tx.antrean.update({
          where: { id: antreanAktif.id },
          data: {
            status: status_antrean.SEDANG_DIPERIKSA,
            versi_sinkronisasi: version,
          },
        });

        await tx.riwayat_pendaftaran.update({
          where: { id: payload_utama.riwayat_pendaftaran_id },
          data: {
            status_antrean: status_antrean.SEDANG_DIPERIKSA,
            ...(riwayatPendaftaran.waktu_diperiksa ? {} : { waktu_diperiksa: now }),
          },
        });
      }
    }

    return {
      baris_disimpan: baris,
      statusAntrean: requiresAnnualFollowUp ? "SEDANG_DIPERIKSA" : "SELESAI",
      requiresAnnualFollowUp,
      followUpForm: requiresAnnualFollowUp ? "Form Kesehatan Jiwa" : undefined,
      pendingAnnualForms,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });
}


// ─── §13 — Split Payload & Persistence K3 ────────────────────────────────────

/**
 * §13, §14 — Menyimpan hasil skrining K3 dengan split payload atomik.
 *
 * Apabila form skrining K3 (Form Dewasa/Lansia) disubmit bersamaan dengan
 * form tahunan (Kesehatan Jiwa, SKILAS, dan/atau AKS), sistem melakukan
 * split payload dan menyimpan sebagai baris-baris terpisah di hasil_skrining (§13.1).
 *
 * §13.2 — Setiap baris split mempertahankan riwayat_pendaftaran_id dan
 * tanggal_kunjungan yang identik. Sasaran K3 (Dewasa/Lansia) tidak memiliki
 * Status Medis, sehingga sesi_kehamilan_id = null untuk seluruh baris K3.
 *
 * §13.4 — kategori_form_skrining menggunakan Jenis Form Skrining, bukan K2/K3.
 *
 * §14.1 — Backend memvalidasi usia server-side ≥ 18 sebelum menyimpan Form KJ.
 * §14.2 — Backend memvalidasi frekuensi Form KJ maksimal 1 kali per tahun.
 * §14.3 — Pengecekan riwayat Form KJ dilakukan atomik bersama persistence.
 * §14.5 — Pengecekan riwayat Form SKILAS dilakukan atomik bersama persistence.
 *
 * §24.6 poin 8 — Seluruh proses dalam satu Atomic Transaction.
 *
 * §24.6 poin 9 & 10 — Persistence Interruption Recovery:
 *   Rollback otomatis oleh Prisma transaction menjamin bahwa apabila proses terputus
 *   sebelum commit berhasil, tidak ada data parsial yang tersimpan. Status antrean
 *   ditentukan oleh last persisted state, bukan oleh data input yang belum berhasil commit.
 *
 * §24.6 poin 11 — Idempoten / Retry Reconciliation:
 *   Sebelum persistence, fungsi ini merekonsiliasi hasil berdasarkan compound key
 *   (warga_id + tanggal_kunjungan + kategori_form_skrining). Apabila seluruh baris
 *   sudah tersimpan dari submission sebelumnya dengan riwayat_pendaftaran_id yang
 *   sama, fungsi mengembalikan hasil rekonsiliasi tanpa membuat baris baru.
 *
 * §7.2 — Backend mengalkulasi ulang usia server-side; nilai usia frontend diabaikan.
 *
 * @param payload SplitPayloadK3Input (raw — akan di-parse ulang oleh schema)
 * @returns { baris_disimpan: number; rekonsiliasi?: boolean }
 * @throws ZodError jika payload tidak valid
 * @throws Error apabila constraint §14 dilanggar
 */
export interface SimpanHasilSkriningK3Options {
  queueId?: string;
  skipAnnualFollowUp?: boolean;
  skippedAnnualForms?: string[];
  isLastAnnualForm?: boolean;
  pencatatKaderId?: number | null;
  pencatatNamaSnapshot?: string | null;
}

export interface SimpanHasilSkriningK3Result {
  baris_disimpan: number;
  rekonsiliasi?: boolean;
  statusAntrean?: string;
  requiresAnnualFollowUp?: boolean;
  followUpForm?: string;
  pendingAnnualForms?: string[];
}

/**
 * §13 — Split payload Form Skrining K3 + persistence atomik multi-baris.
 *
 * @param payload SplitPayloadK3Input (raw — akan di-parse ulang oleh schema)
 * @param options Opsi queueId dan skipAnnualFollowUp
 * @returns SimpanHasilSkriningK3Result
 * @throws ZodError jika payload tidak valid
 * @throws Error apabila constraint §14 dilanggar
 */
export async function simpanHasilSkriningK3(
  payload: SplitPayloadK3Input,
  options?: SimpanHasilSkriningK3Options,
): Promise<SimpanHasilSkriningK3Result> {
  const validated = splitPayloadK3Schema.parse(payload);

  return prisma.$transaction(async (tx) => {
    const {
      payload_utama,
      payload_kesehatan_jiwa,
      payload_skilas,
      payload_aks,
    } = validated;

    // §3.3 & §3.4 — Validasi riwayat_pendaftaran dan derive tanggal_kunjungan dari waktu_daftar
    const riwayatPendaftaran = await tx.riwayat_pendaftaran.findUniqueOrThrow({
      where: { id: payload_utama.riwayat_pendaftaran_id },
      select: {
        id: true,
        warga_id: true,
        waktu_daftar: true,
        waktu_diperiksa: true,
      },
    });

    if (riwayatPendaftaran.warga_id !== payload_utama.warga_id) {
      throw new Error("Data warga tidak sesuai dengan riwayat pendaftaran.");
    }

    const tanggalKunjungan = deriveTanggalKunjungan(riwayatPendaftaran.waktu_daftar);
    const tahunBerjalan = getCalendarDateInJakarta(tanggalKunjungan).year;

    // §24.6 poin 11 — Retry Reconciliation: Cek apakah submission ini sudah dipersist
    // sebelumnya. Jika ya, kembalikan hasil rekonsiliasi tanpa membuat baris baru.
    const kategoriForms = [payload_utama.kategori_form_skrining];
    if (payload_kesehatan_jiwa != null && !options?.skipAnnualFollowUp) kategoriForms.push("Form Kesehatan Jiwa");
    if (payload_skilas != null && !options?.skipAnnualFollowUp) kategoriForms.push("Form SKILAS");
    if (payload_aks != null && !options?.skipAnnualFollowUp) kategoriForms.push("Form AKS");

    const rekonsiliasi = await rekonsiliasiHasilSkrining(
      payload_utama.warga_id,
      payload_utama.riwayat_pendaftaran_id,
      tanggalKunjungan,
      kategoriForms,
      tx,
    );
    if (rekonsiliasi.sudahTersimpan) {
      let finalStatus = "SELESAI";
      const antreanAktif = await tx.antrean.findFirst({
        where: {
          ...(options?.queueId
            ? { id: options.queueId }
            : { riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id }),
          kategori: "KLUSTER_3",
        },
      });

      if (
        antreanAktif &&
        (antreanAktif.status === status_antrean.DIPANGGIL ||
          antreanAktif.status === status_antrean.SEDANG_DIPERIKSA)
      ) {
        if (options?.skipAnnualFollowUp) {
          const now = new Date();
          const version = await advanceSynchronizationVersion(tx, antreanAktif.tanggal_operasional, {
            category: antreanAktif.kategori,
            queueId: antreanAktif.id,
            type: jenis_event_antrean.SELESAI,
          });

          await tx.antrean.update({
            where: { id: antreanAktif.id },
            data: {
              status: status_antrean.SELESAI,
              versi_sinkronisasi: version,
            },
          });

          await tx.riwayat_pendaftaran.update({
            where: { id: payload_utama.riwayat_pendaftaran_id },
            data: {
              status_antrean: status_antrean.SELESAI,
              waktu_selesai: now,
              ...(riwayatPendaftaran.waktu_diperiksa ? {} : { waktu_diperiksa: now }),
            },
          });
          finalStatus = "SELESAI";
        } else {
          finalStatus = antreanAktif.status;
        }
      }

      // Hitung pendingAnnualForms untuk reconciliation jika belum skip
      let requiresAnnualFollowUpRec = false;
      const pendingRec: string[] = [];
      if (!options?.skipAnnualFollowUp && !options?.isLastAnnualForm) {
        const derivedWarga = await hitungUsiaServerSide(payload_utama.warga_id, tx);
        const masterWarga = await tx.master_warga.findUnique({
          where: { id: payload_utama.warga_id },
          select: { jenis_kelamin: true, status_medis: true },
        });
        const jenisKelamin =
          (masterWarga?.jenis_kelamin as string) === "PEREMPUAN" || (masterWarga?.jenis_kelamin as string) === "Perempuan"
            ? "Perempuan"
            : "Laki-laki";
        const statusMedis =
          masterWarga?.status_medis === "IBU_HAMIL"
            ? "Ibu Hamil"
            : masterWarga?.status_medis === "IBU_NIFAS"
              ? "Ibu Nifas"
              : masterWarga?.status_medis === "IBU_MENYUSUI"
                ? "Ibu Menyusui"
                : (masterWarga?.status_medis as StatusMedis | null);
        const aturanAktifK3Rec = await getAturanStatusUsiaAktif({ db: tx });
        const formsEligible = getFormYangDiizinkanUntukMeja(
          "KLUSTER_3",
          {
            usia: derivedWarga.usia,
            jenis_kelamin: jenisKelamin,
            status_usia: hitungStatusUsia(derivedWarga.usia_bulan, derivedWarga.usia, aturanAktifK3Rec),
            sasaran_individu: derivedWarga.sasaran_individu as SasaranIndividu,
            status_medis: statusMedis,
          },
          aturanAktifK3Rec,
        );
        const isAksEligible = formsEligible.some((f) => f.jenis_form === "Form AKS");
        const aksSudahTerisi = isAksEligible ? await cekRiwayatAks(payload_utama.warga_id, tahunBerjalan, tx) : true;
        const isSkilasEligible = formsEligible.some((f) => f.jenis_form === "Form SKILAS");
        const skilasSudahTerisi = isSkilasEligible ? await cekRiwayatSkilas(payload_utama.warga_id, tahunBerjalan, tx) : true;
        const isKjEligible = formsEligible.some((f) => f.jenis_form === "Form Kesehatan Jiwa");
        const kjSudahTerisi = isKjEligible ? await cekRiwayatKesehatanJiwa(payload_utama.warga_id, tahunBerjalan, tx) : true;
        const skippedSet = normalizeValidatedSkippedAnnualForms(
          options?.skippedAnnualForms,
          ALLOWED_ANNUAL_FORMS_K3,
        );
        if (isKjEligible && !kjSudahTerisi && !skippedSet.has("Form Kesehatan Jiwa")) pendingRec.push("Form Kesehatan Jiwa");
        if (isSkilasEligible && !skilasSudahTerisi && !skippedSet.has("Form SKILAS")) pendingRec.push("Form SKILAS");
        if (isAksEligible && !aksSudahTerisi && !skippedSet.has("Form AKS")) pendingRec.push("Form AKS");
        requiresAnnualFollowUpRec = pendingRec.length > 0;
      }

      return {
        baris_disimpan: rekonsiliasi.baris_disimpan,
        rekonsiliasi: true,
        statusAntrean: requiresAnnualFollowUpRec ? "SEDANG_DIPERIKSA" : finalStatus,
        requiresAnnualFollowUp: requiresAnnualFollowUpRec,
        followUpForm: requiresAnnualFollowUpRec ? pendingRec[0] : undefined,
        pendingAnnualForms: pendingRec,
      };
    }

    // §11.3 — Validasi Otoritas Meja Kluster 3
    const K3_ALLOWED_PRIMARY_FORMS = ["Form Dewasa/Lansia"];
    if (!K3_ALLOWED_PRIMARY_FORMS.includes(payload_utama.kategori_form_skrining)) {
      throw new Error("Meja Kluster 3 tidak berwenang memproses form skrining ini.");
    }

    // §7.2 Security Override — Kalkulasi usia server-side dari tanggal_lahir DB
    const derivedWarga = await hitungUsiaServerSide(payload_utama.warga_id, tx);
    const usiaServerSide = derivedWarga.usia;

    const aturanAktifK3 = await getAturanStatusUsiaAktif({ db: tx });
    const ambangK3 = getAmbangUsia(aturanAktifK3);
    if (usiaServerSide < ambangK3.dewasaMinTahun) {
      throw new Error(
        `Form Dewasa/Lansia hanya dapat diisi untuk sasaran berusia ${ambangK3.dewasaMinTahun} tahun ke atas.`,
      );
    }

    // §11.3 — Validasi Eligibility
    const masterWarga = await tx.master_warga.findUniqueOrThrow({
      where: { id: payload_utama.warga_id },
      select: {
        jenis_kelamin: true,
        status_medis: true,
        no_hp: true,
      },
    });
    const jenisKelamin =
      (masterWarga.jenis_kelamin as string) === "PEREMPUAN" || (masterWarga.jenis_kelamin as string) === "Perempuan"
        ? "Perempuan"
        : "Laki-laki";
    const statusMedis =
      masterWarga.status_medis === "IBU_HAMIL"
        ? "Ibu Hamil"
        : masterWarga.status_medis === "IBU_NIFAS"
          ? "Ibu Nifas"
          : masterWarga.status_medis === "IBU_MENYUSUI"
            ? "Ibu Menyusui"
            : (masterWarga.status_medis as StatusMedis | null);

    const statusUsia = hitungStatusUsia(derivedWarga.usia_bulan, derivedWarga.usia, aturanAktifK3);
    const formsEligible = getFormYangDiizinkanUntukMeja(
      "KLUSTER_3",
      {
        usia: derivedWarga.usia,
        jenis_kelamin: jenisKelamin,
        status_usia: statusUsia,
        sasaran_individu: derivedWarga.sasaran_individu as SasaranIndividu,
        status_medis: statusMedis,
      },
      aturanAktifK3,
    );
    if (!formsEligible.some((f) => f.jenis_form === payload_utama.kategori_form_skrining)) {
      throw new Error("Sasaran tidak memenuhi syarat (eligibility) untuk form skrining ini.");
    }

    // ─── Simpan baris utama Form Dewasa/Lansia (idempoten per compound unique) ──
    const existingUtama = await tx.hasil_skrining.findUnique({
      where: {
        warga_id_tanggal_kunjungan_kategori_form_skrining: {
          warga_id: payload_utama.warga_id,
          tanggal_kunjungan: tanggalKunjungan,
          kategori_form_skrining: payload_utama.kategori_form_skrining,
        },
      },
    });

    let baris = 0;
    if (!existingUtama) {
      // Validasi nilai data klinis Form Dewasa/Lansia (BB > 1 kg, TB > 20 cm)
      const pjDewasa = (payload_utama.payload_jawaban ?? {}) as Record<string, unknown>;
      const bb = pjDewasa["berat_badan"];
      const tb = pjDewasa["tinggi_badan"];
      if (bb !== null && bb !== undefined && (typeof bb !== "number" || bb <= 1)) {
        throw new Error(
          "Berat Badan tidak valid atau tidak memenuhi batas rasionalitas anatomis (> 1 kg).",
        );
      }
      if (tb !== null && tb !== undefined && (typeof tb !== "number" || tb <= 20)) {
        throw new Error(
          "Tinggi Badan tidak valid atau tidak memenuhi batas rasionalitas anatomis (> 20 cm).",
        );
      }
      // §3.8 & §3.9 — Server-side derivation of kesimpulan_rujukan & indikator_tbc_positif
      // Indikator bisnis Wajib Rujuk!:
      // 1. Section 3: Tekanan Darah Tinggi ATAU Gula Darah Tinggi
      // 2. Section 5: Skor PUMA > 6 (jika usia >= 40 tahun)
      // 3. Section 6: Gejala TBC >= 2
      const s3Rujukan = evaluasiIndikatorSection3DewasaLansia({
        tekanan_darah:
          typeof pjDewasa["tekanan_darah"] === "string"
            ? (pjDewasa["tekanan_darah"] as TekananDarahKlasifikasiK3Option)
            : null,
        gula_darah:
          typeof pjDewasa["gula_darah"] === "string"
            ? (pjDewasa["gula_darah"] as GulaDarahK3Option)
            : null,
      });
      const s5Rujukan = evaluasiIndikatorSection5DewasaLansia(
        typeof pjDewasa["skor_puma"] === "number" ? pjDewasa["skor_puma"] : null,
      );
      const s6TbcRujukan = evaluasiIndikatorSection6DewasaLansia({
        batuk_terus_menerus: pjDewasa["batuk_terus_menerus"] as string | null,
        demam_lebih_2_minggu: pjDewasa["demam_lebih_2_minggu"] as string | null,
        bb_tidak_naik_atau_turun_2_bulan: pjDewasa["bb_tidak_naik_atau_turun_2_bulan"] as string | null,
        kontak_erat_pasien_tbc: pjDewasa["kontak_erat_pasien_tbc"] as string | null,
      });
      const kesimpulanRujukanDewasaLansia = s3Rujukan || s5Rujukan || s6TbcRujukan;
      const indikatorTbcPositifDewasaLansia = s6TbcRujukan;

      // §16.4 Snapshot usia pada payload_jawaban (selalu paksa usia server-side)
      const payloadJawabanUtamaSnapshotted: Record<string, unknown> = {
        ...pjDewasa,
        usia: usiaServerSide,
      };
      const payloadJawabanUtamaTersinkron = await sinkronisasiDanSnapshotProfilSkrining(tx, {
        wargaId: payload_utama.warga_id,
        kategoriForm: payload_utama.kategori_form_skrining,
        payloadJawaban: payloadJawabanUtamaSnapshotted,
        pencatatKaderId: options?.pencatatKaderId ?? null,
        pencatatNamaSnapshot: options?.pencatatNamaSnapshot ?? null,
        modul: "Meja Kluster 3",
      });

      await tx.hasil_skrining.create({
        data: {
          riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id,
          warga_id: payload_utama.warga_id,
          tanggal_kunjungan: tanggalKunjungan,
          kategori_form_skrining: payload_utama.kategori_form_skrining,
          payload_jawaban: payloadJawabanUtamaTersinkron as Prisma.InputJsonValue,
          kesimpulan_rujukan: kesimpulanRujukanDewasaLansia,
          indikator_tbc_positif: indikatorTbcPositifDewasaLansia,
          sesi_kehamilan_id: null,
          pencatat_kader_id: options?.pencatatKaderId ?? null,
          pencatat_nama_snapshot: options?.pencatatNamaSnapshot?.trim().slice(0, 100) || null,
        },
      });
      baris++;
    } else {
      baris++;
    }

    // ─── §13 Split — Form Kesehatan Jiwa (form tahunan K3) ───────────────────
    if (payload_kesehatan_jiwa != null && !options?.skipAnnualFollowUp) {
      const isKjAllowedK3 = formsEligible.some(
        (f) => f.jenis_form === "Form Kesehatan Jiwa",
      );
      if (usiaServerSide < ambangK3.dewasaMinTahun || !isKjAllowedK3) {
        throw new Error(
          `Form Kesehatan Jiwa tidak dapat diisi untuk sasaran berusia di bawah ${ambangK3.dewasaMinTahun} tahun.`,
        );
      }

      const existingKj = await tx.hasil_skrining.findUnique({
        where: {
          warga_id_tanggal_kunjungan_kategori_form_skrining: {
            warga_id: payload_utama.warga_id,
            tanggal_kunjungan: tanggalKunjungan,
            kategori_form_skrining: "Form Kesehatan Jiwa",
          },
        },
      });

      if (!existingKj) {
        const sudahTerisiKj = await cekRiwayatKesehatanJiwa(
          payload_utama.warga_id,
          tahunBerjalan,
          tx,
        );

        if (sudahTerisiKj) {
          throw new Error(
            "Form Kesehatan Jiwa sudah pernah diisi pada tahun berjalan (Januari–Desember). " +
            "Tidak dapat disimpan lebih dari satu kali dalam satu tahun.",
          );
        }

        const pjKj = (payload_kesehatan_jiwa.payload_jawaban ?? {}) as Record<string, unknown>;
        const payloadJawabanKjSnapshotted: Record<string, unknown> = {
          ...pjKj,
          usia: usiaServerSide,
        };

        // §3.8 — Server-side evaluation kesimpulan_rujukan Form Kesehatan Jiwa
        const evalKj = evaluasiKesimpulanRujukanKesehatanJiwa(pjKj);

        await tx.hasil_skrining.create({
          data: {
            riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id,
            warga_id: payload_utama.warga_id,
            tanggal_kunjungan: tanggalKunjungan,
            kategori_form_skrining: "Form Kesehatan Jiwa",
            payload_jawaban: payloadJawabanKjSnapshotted as Prisma.InputJsonValue,
            kesimpulan_rujukan: evalKj.kesimpulanRujukan,
            indikator_tbc_positif:
              payload_kesehatan_jiwa.indikator_tbc_positif ?? false,
            sesi_kehamilan_id: null,
            pencatat_kader_id: options?.pencatatKaderId ?? null,
            pencatat_nama_snapshot: options?.pencatatNamaSnapshot?.trim().slice(0, 100) || null,
          },
        });

        baris++;
      } else {
        baris++;
      }
    }

    // ─── §13 Split — Form SKILAS (form tahunan, usia ≥ ambang Lansia aktif) ──
    if (payload_skilas != null && !options?.skipAnnualFollowUp) {
      const isSkilasAllowedK3 = formsEligible.some(
        (f) => f.jenis_form === "Form SKILAS",
      );
      if (usiaServerSide < ambangK3.lansiaMinTahun || !isSkilasAllowedK3) {
        throw new Error(
          `Form SKILAS hanya dapat diisi untuk sasaran berusia ${ambangK3.lansiaMinTahun} tahun ke atas.`,
        );
      }

      const existingSkilas = await tx.hasil_skrining.findUnique({
        where: {
          warga_id_tanggal_kunjungan_kategori_form_skrining: {
            warga_id: payload_utama.warga_id,
            tanggal_kunjungan: tanggalKunjungan,
            kategori_form_skrining: "Form SKILAS",
          },
        },
      });

      if (!existingSkilas) {
        const sudahTerisiSkilas = await cekRiwayatSkilas(
          payload_utama.warga_id,
          tahunBerjalan,
          tx,
        );

        if (sudahTerisiSkilas) {
          throw new Error(
            "Form SKILAS sudah pernah diisi pada tahun berjalan. " +
            "Tidak dapat disimpan lebih dari satu kali dalam satu tahun.",
          );
        }

        const pjSkilas = (payload_skilas.payload_jawaban ?? {}) as Record<string, unknown>;

        // §Section 1 — Validasi waktu_ke_posyandu: tidak boleh berada di masa depan
        if (pjSkilas["waktu_ke_posyandu"]) {
          const wkpDate = new Date(pjSkilas["waktu_ke_posyandu"] as string);
          const { year, month, day } = getCalendarDateInJakarta(new Date());
          const todayEnd = new Date(
            Date.UTC(year, month - 1, day, 23, 59, 59, 999) - 7 * 60 * 60 * 1000,
          );
          if (wkpDate > todayEnd) {
            throw new Error(
              "Waktu ke Posyandu pada Form SKILAS tidak boleh berada di masa depan.",
            );
          }
        }

        // §Identitas — Sinkronisasi No HP ke master_warga jika sebelumnya kosong
        if (
          !masterWarga.no_hp &&
          typeof pjSkilas["no_hp"] === "string" &&
          pjSkilas["no_hp"].trim() !== ""
        ) {
          await tx.master_warga.update({
            where: { id: payload_utama.warga_id },
            data: { no_hp: pjSkilas["no_hp"].trim() },
          });
        }

        const payloadJawabanSkilasSnapshotted: Record<string, unknown> = {
          ...pjSkilas,
          usia: usiaServerSide,
        };

        const kesimpulanRujukanSkilas = evaluasiIndikatorSection2Skilas(
          payloadJawabanSkilasSnapshotted,
        );

        await tx.hasil_skrining.create({
          data: {
            riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id,
            warga_id: payload_utama.warga_id,
            tanggal_kunjungan: tanggalKunjungan,
            kategori_form_skrining: "Form SKILAS",
            payload_jawaban: payloadJawabanSkilasSnapshotted as Prisma.InputJsonValue,
            kesimpulan_rujukan: kesimpulanRujukanSkilas,
            indikator_tbc_positif: false,
            sesi_kehamilan_id: null,
            pencatat_kader_id: options?.pencatatKaderId ?? null,
            pencatat_nama_snapshot: options?.pencatatNamaSnapshot?.trim().slice(0, 100) || null,
          },
        });

        baris++;
      } else {
        baris++;
      }
    }

    // ─── §13 Split — Form AKS (form tahunan, usia ≥ ambang Lansia aktif) ─────
    if (payload_aks != null && !options?.skipAnnualFollowUp) {
      const isAksAllowedK3 = formsEligible.some(
        (f) => f.jenis_form === "Form AKS",
      );
      if (usiaServerSide < ambangK3.lansiaMinTahun || !isAksAllowedK3) {
        throw new Error(
          `Form AKS hanya dapat diisi untuk sasaran berusia ${ambangK3.lansiaMinTahun} tahun ke atas.`,
        );
      }

      const existingAks = await tx.hasil_skrining.findUnique({
        where: {
          warga_id_tanggal_kunjungan_kategori_form_skrining: {
            warga_id: payload_utama.warga_id,
            tanggal_kunjungan: tanggalKunjungan,
            kategori_form_skrining: "Form AKS",
          },
        },
      });

      if (!existingAks) {
        const sudahTerisiAks = await cekRiwayatAks(
          payload_utama.warga_id,
          tahunBerjalan,
          tx,
        );

        if (sudahTerisiAks) {
          throw new Error(
            "Form AKS sudah pernah diisi pada tahun berjalan. " +
            "Tidak dapat disimpan lebih dari satu kali dalam satu tahun.",
          );
        }

        const pjAks = (payload_aks.payload_jawaban ?? {}) as Record<string, unknown>;

        // §Section 1 — Validasi waktu_ke_posyandu: tidak boleh berada di masa depan
        if (pjAks["waktu_ke_posyandu"]) {
          const wkpDate = new Date(pjAks["waktu_ke_posyandu"] as string);
          const { year, month, day } = getCalendarDateInJakarta(new Date());
          const todayEnd = new Date(
            Date.UTC(year, month - 1, day, 23, 59, 59, 999) - 7 * 60 * 60 * 1000,
          );
          if (wkpDate > todayEnd) {
            throw new Error(
              "Waktu ke Posyandu pada Form AKS tidak boleh berada di masa depan.",
            );
          }
        }

        // §Identitas — Sinkronisasi No HP ke master_warga jika sebelumnya kosong
        if (
          !masterWarga.no_hp &&
          typeof pjAks["no_hp"] === "string" &&
          pjAks["no_hp"].trim() !== ""
        ) {
          await tx.master_warga.update({
            where: { id: payload_utama.warga_id },
            data: { no_hp: pjAks["no_hp"].trim() },
          });
        }

        const payloadJawabanAksSnapshotted: Record<string, unknown> = {
          ...pjAks,
          usia: usiaServerSide,
        };
        const payloadJawabanAksTersinkron = await sinkronisasiDanSnapshotProfilSkrining(tx, {
          wargaId: payload_utama.warga_id,
          kategoriForm: "Form AKS",
          payloadJawaban: payloadJawabanAksSnapshotted,
          pencatatKaderId: options?.pencatatKaderId ?? null,
          pencatatNamaSnapshot: options?.pencatatNamaSnapshot ?? null,
          modul: "Meja Kluster 3",
        });

        const kesimpulanRujukanAks = evaluasiIndikatorSection2Aks(
          payloadJawabanAksTersinkron,
        );

        await tx.hasil_skrining.create({
          data: {
            riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id,
            warga_id: payload_utama.warga_id,
            tanggal_kunjungan: tanggalKunjungan,
            kategori_form_skrining: "Form AKS",
            payload_jawaban: payloadJawabanAksTersinkron as Prisma.InputJsonValue,
            kesimpulan_rujukan: kesimpulanRujukanAks,
            indikator_tbc_positif: payload_aks.indikator_tbc_positif ?? false,
            sesi_kehamilan_id: null,
            pencatat_kader_id: options?.pencatatKaderId ?? null,
            pencatat_nama_snapshot: options?.pencatatNamaSnapshot?.trim().slice(0, 100) || null,
          },
        });

        baris++;
      } else {
        baris++;
      }
    }

    // ─── §11.4 — Pemeriksaan Riwayat Skrining Tahunan Kluster 3 ────────────────
    const isKjEligible = formsEligible.some((f) => f.jenis_form === "Form Kesehatan Jiwa");
    const kjSudahTerisi = isKjEligible
      ? await cekRiwayatKesehatanJiwa(payload_utama.warga_id, tahunBerjalan, tx)
      : true;

    const isSkilasEligible = formsEligible.some((f) => f.jenis_form === "Form SKILAS");
    const skilasSudahTerisi = isSkilasEligible
      ? await cekRiwayatSkilas(payload_utama.warga_id, tahunBerjalan, tx)
      : true;

    const isAksEligible = formsEligible.some((f) => f.jenis_form === "Form AKS");
    const aksSudahTerisi = isAksEligible
      ? await cekRiwayatAks(payload_utama.warga_id, tahunBerjalan, tx)
      : true;

    const skippedSet = normalizeValidatedSkippedAnnualForms(
      options?.skippedAnnualForms,
      ALLOWED_ANNUAL_FORMS_K3,
    );
    const pendingAnnualForms: string[] = [];
    if (isKjEligible && !kjSudahTerisi && !skippedSet.has("Form Kesehatan Jiwa")) {
      pendingAnnualForms.push("Form Kesehatan Jiwa");
    }
    if (isSkilasEligible && !skilasSudahTerisi && !skippedSet.has("Form SKILAS")) {
      pendingAnnualForms.push("Form SKILAS");
    }
    if (isAksEligible && !aksSudahTerisi && !skippedSet.has("Form AKS")) {
      pendingAnnualForms.push("Form AKS");
    }

    const requiresAnnualFollowUp =
      !options?.isLastAnnualForm &&
      pendingAnnualForms.length > 0 &&
      !options?.skipAnnualFollowUp;

    // ─── Transisi Status Antrean Selesai ─────────────────────────────────────
    if (!requiresAnnualFollowUp) {
      const antreanAktif = await tx.antrean.findFirst({
        where: {
          ...(options?.queueId
            ? { id: options.queueId }
            : { riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id }),
          kategori: "KLUSTER_3",
        },
      });

      if (
        antreanAktif &&
        (antreanAktif.status === status_antrean.DIPANGGIL ||
          antreanAktif.status === status_antrean.SEDANG_DIPERIKSA)
      ) {
        const now = new Date();
        const version = await advanceSynchronizationVersion(tx, antreanAktif.tanggal_operasional, {
          category: antreanAktif.kategori,
          queueId: antreanAktif.id,
          type: jenis_event_antrean.SELESAI,
        });

        await tx.antrean.update({
          where: { id: antreanAktif.id },
          data: {
            status: status_antrean.SELESAI,
            versi_sinkronisasi: version,
          },
        });

        await tx.riwayat_pendaftaran.update({
          where: { id: payload_utama.riwayat_pendaftaran_id },
          data: {
            status_antrean: status_antrean.SELESAI,
            waktu_selesai: now,
            ...(riwayatPendaftaran.waktu_diperiksa ? {} : { waktu_diperiksa: now }),
          },
        });
      }
    } else {
      const antreanAktif = await tx.antrean.findFirst({
        where: {
          ...(options?.queueId
            ? { id: options.queueId }
            : { riwayat_pendaftaran_id: payload_utama.riwayat_pendaftaran_id }),
          kategori: "KLUSTER_3",
        },
      });

      if (antreanAktif && antreanAktif.status === status_antrean.DIPANGGIL) {
        const now = new Date();
        const version = await advanceSynchronizationVersion(tx, antreanAktif.tanggal_operasional, {
          category: antreanAktif.kategori,
          queueId: antreanAktif.id,
          type: jenis_event_antrean.STATUS_BERUBAH,
        });

        await tx.antrean.update({
          where: { id: antreanAktif.id },
          data: {
            status: status_antrean.SEDANG_DIPERIKSA,
            versi_sinkronisasi: version,
          },
        });

        await tx.riwayat_pendaftaran.update({
          where: { id: payload_utama.riwayat_pendaftaran_id },
          data: {
            status_antrean: status_antrean.SEDANG_DIPERIKSA,
            waktu_diperiksa: now,
          },
        });
      }
    }

    return {
      baris_disimpan: baris,
      statusAntrean: requiresAnnualFollowUp ? "SEDANG_DIPERIKSA" : "SELESAI",
      requiresAnnualFollowUp,
      followUpForm: pendingAnnualForms[0],
      pendingAnnualForms,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });
}

// ─── §7 — Riwayat Skrining & Kewajiban Tahunan Meja Kluster 2 ──────────────────

export interface KewajibanSkriningTahunanK2Result {
  hasPendingAnnualScreening: boolean;
  pendingForms: string[];
  completedForms: string[];
}

/**
 * §7.3 & §7.4 — Pengecekan Riwayat & Source of Truth Kewajiban Skrining Tahunan Meja Kluster 2.
 *
 * Status kewajiban skrining tahunan ditentukan berdasarkan:
 *   - Riwayat hasil_skrining.
 *   - Aturan eligibility backend (Sasaran Ibu Hamil/Nifas/Menyusui usia ≥ 18 tahun).
 * Status kewajiban TIDAK BOLEH ditentukan semata-mata berdasarkan elemen visual UI (§7.3).
 *
 * §14.4 — Carry-over dilarang: Hasil tahun sebelumnya tidak menggantikan kewajiban tahun berjalan.
 *
 * @param wargaId       ID warga dari master_warga
 * @param options       Opsi opsional (tahunBerjalan, tx)
 * @returns { hasPendingAnnualScreening, pendingForms, completedForms }
 */
const K2_PRIMARY_FORMS = [
  "Form Bayi/Balita/Apras",
  "Form Anak/Remaja",
  "Form Ibu Hamil",
  "Form Ibu Nifas/Menyusui",
] as const;

export const CANONICAL_K2_FORMS = [
  ...K2_PRIMARY_FORMS,
  "Form Kesehatan Jiwa",
] as const;

function normalizeStatusMedisValue(raw: string | null | undefined): StatusMedis | null {
  if (raw === "IBU_HAMIL" || raw === "Ibu Hamil") return "Ibu Hamil";
  if (raw === "IBU_NIFAS" || raw === "Ibu Nifas") return "Ibu Nifas";
  if (raw === "IBU_MENYUSUI" || raw === "Ibu Menyusui") return "Ibu Menyusui";
  return null;
}

function normalizeJenisKelaminValue(raw: string | null | undefined): "Perempuan" | "Laki-laki" {
  return raw === "PEREMPUAN" || raw === "Perempuan" ? "Perempuan" : "Laki-laki";
}

function isWargaEligibleK2Annual(
  warga: {
    status_keaktifan_warga: string;
    jenis_kelamin: string;
    status_medis: string | null;
    tanggal_lahir: Date;
    tanggal_meninggal: Date | null;
  },
  aturanAktif: readonly AturanStatusUsiaItem[],
): { eligible: boolean; derived: ReturnType<typeof hitungDerivedWarga>; statusMedis: StatusMedis | null; jenisKelamin: "Perempuan" | "Laki-laki" } {
  const statusMedis = normalizeStatusMedisValue(warga.status_medis);
  const jenisKelamin = normalizeJenisKelaminValue(warga.jenis_kelamin);
  const ambang = getAmbangUsia(aturanAktif);
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    statusMedis,
    jenisKelamin,
    aturanAktif,
  );

  const eligible =
    warga.status_keaktifan_warga === "AKTIF" &&
    statusMedis !== null &&
    jenisKelamin === "Perempuan" &&
    derived.usia >= ambang.dewasaMinTahun &&
    derived.usia <= ambang.statusMedisMaxTahun;

  return { eligible, derived, statusMedis, jenisKelamin };
}

function getK3RequiredAnnualForms(
  warga: {
    status_keaktifan_warga: string;
    jenis_kelamin: string;
    status_medis: string | null;
    tanggal_lahir: Date;
    tanggal_meninggal: Date | null;
  },
  aturanAktif: readonly AturanStatusUsiaItem[],
): { forms: string[]; derived: ReturnType<typeof hitungDerivedWarga>; jenisKelamin: "Perempuan" | "Laki-laki" } {
  const statusMedis = normalizeStatusMedisValue(warga.status_medis);
  const jenisKelamin = normalizeJenisKelaminValue(warga.jenis_kelamin);
  const ambang = getAmbangUsia(aturanAktif);
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    statusMedis,
    jenisKelamin,
    aturanAktif,
  );

  if (warga.status_keaktifan_warga !== "AKTIF") {
    return { forms: [], derived, jenisKelamin };
  }

  // Kecualikan perempuan usia < 60 (<= statusMedisMaxTahun) yang memiliki status_medis aktif (ranah K2)
  if (
    jenisKelamin === "Perempuan" &&
    statusMedis !== null &&
    derived.usia <= ambang.statusMedisMaxTahun
  ) {
    return { forms: [], derived, jenisKelamin };
  }

  if (derived.usia < ambang.dewasaMinTahun) {
    return { forms: [], derived, jenisKelamin };
  }

  const forms: string[] = ["Form Kesehatan Jiwa"];
  if (derived.usia >= ambang.lansiaMinTahun) {
    forms.push("Form SKILAS", "Form AKS");
  }
  return { forms, derived, jenisKelamin };
}

export async function cekKewajibanSkriningTahunanK2(
  wargaId: number,
  options?: {
    tahunBerjalan?: number;
    tx?: Prisma.TransactionClient;
  }
): Promise<KewajibanSkriningTahunanK2Result> {
  const client = options?.tx ?? prisma;
  const currentYear =
    options?.tahunBerjalan ?? getCalendarDateInJakarta(getOperationalDate()).year;

  const warga = await client.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      tanggal_lahir: true,
      tanggal_meninggal: true,
      status_medis: true,
      status_keaktifan_warga: true,
      jenis_kelamin: true,
    },
  });

  const aturanAktif = await getAturanStatusUsiaAktif({ db: options?.tx });
  const { eligible: isEligibleKj } = isWargaEligibleK2Annual(
    {
      status_keaktifan_warga: warga.status_keaktifan_warga as string,
      jenis_kelamin: warga.jenis_kelamin as string,
      status_medis: warga.status_medis as string | null,
      tanggal_lahir: warga.tanggal_lahir,
      tanggal_meninggal: warga.tanggal_meninggal,
    },
    aturanAktif,
  );

  if (!isEligibleKj) {
    return {
      hasPendingAnnualScreening: false,
      pendingForms: [],
      completedForms: [],
    };
  }

  // Pengecekan riwayat Form Kesehatan Jiwa pada tahun berjalan (Januari-Desember)
  // §14.3 & §14.4 (Tanpa carry-over)
  const awalTahun = new Date(Date.UTC(currentYear, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(currentYear + 1, 0, 1));

  const existingKj = await client.hasil_skrining.findFirst({
    where: {
      warga_id: wargaId,
      kategori_form_skrining: "Form Kesehatan Jiwa",
      tanggal_kunjungan: {
        gte: awalTahun,
        lt: awalTahunBerikutnya,
      },
    },
    select: { id: true },
  });

  if (existingKj) {
    return {
      hasPendingAnnualScreening: false,
      pendingForms: [],
      completedForms: ["Form Kesehatan Jiwa"],
    };
  }

  return {
    hasPendingAnnualScreening: true,
    pendingForms: ["Form Kesehatan Jiwa"],
    completedForms: [],
  };
}

export interface KewajibanSkriningTahunanK3Result {
  hasPendingAnnualScreening: boolean;
  pendingForms: string[];
  completedForms: string[];
}

/**
 * §10, §11 — Pengecekan Riwayat & Source of Truth Kewajiban Skrining Tahunan Meja Kluster 3.
 *
 * Status kewajiban skrining tahunan ditentukan berdasarkan:
 *   - Riwayat pada tabel hasil_skrining.
 *   - Aturan eligibility backend K3 (Dewasa 18–59 tahun: Form Kesehatan Jiwa; Lansia ≥ 60 tahun: Form Kesehatan Jiwa, Form SKILAS, Form AKS).
 *
 * §14.4 — Larangan carry-over: Hasil tahun sebelumnya tidak menggantikan kewajiban tahun kalender berjalan.
 *
 * @param wargaId       ID warga dari master_warga
 * @param options       Opsi opsional (tahunBerjalan, tx)
 * @returns { hasPendingAnnualScreening, pendingForms, completedForms }
 */
export async function cekKewajibanSkriningTahunanK3(
  wargaId: number,
  options?: {
    tahunBerjalan?: number;
    tx?: Prisma.TransactionClient;
  }
): Promise<KewajibanSkriningTahunanK3Result> {
  const client = options?.tx ?? prisma;
  const currentYear =
    options?.tahunBerjalan ?? getCalendarDateInJakarta(getOperationalDate()).year;

  const warga = await client.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      tanggal_lahir: true,
      tanggal_meninggal: true,
      status_medis: true,
      status_keaktifan_warga: true,
      jenis_kelamin: true,
    },
  });

  const aturanAktifK3 = await getAturanStatusUsiaAktif({ db: options?.tx });
  const { forms: annualForms } = getK3RequiredAnnualForms(
    {
      status_keaktifan_warga: warga.status_keaktifan_warga as string,
      jenis_kelamin: warga.jenis_kelamin as string,
      status_medis: warga.status_medis as string | null,
      tanggal_lahir: warga.tanggal_lahir,
      tanggal_meninggal: warga.tanggal_meninggal,
    },
    aturanAktifK3,
  );

  if (annualForms.length === 0) {
    return {
      hasPendingAnnualScreening: false,
      pendingForms: [],
      completedForms: [],
    };
  }

  const awalTahun = new Date(Date.UTC(currentYear, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(currentYear + 1, 0, 1));

  const existingRecords = await client.hasil_skrining.findMany({
    where: {
      warga_id: wargaId,
      kategori_form_skrining: { in: annualForms },
      tanggal_kunjungan: {
        gte: awalTahun,
        lt: awalTahunBerikutnya,
      },
    },
    select: { kategori_form_skrining: true },
  });

  const completedSet = new Set(existingRecords.map((r) => r.kategori_form_skrining));
  const pendingForms = annualForms.filter((f) => !completedSet.has(f));
  const completedForms = annualForms.filter((f) => completedSet.has(f));

  return {
    hasPendingAnnualScreening: pendingForms.length > 0,
    pendingForms,
    completedForms,
  };
}

export interface RiwayatSkriningK2Item {
  id: number; // riwayat_pendaftaran.id
  hasilSkriningId: number;
  wargaId: number;
  nama: string;
  nik: string;
  no_kk: string | null;
  jenis_kelamin: string;
  tanggal_lahir: string;
  rt_rw: string;
  sasaran_saat_daftar: string;
  waktu_selesai: string | null;
  tanggal_kunjungan: string;
  kategori_form_skrining: string;
  payload_jawaban: Record<string, unknown>;
  kesimpulan_rujukan: boolean;
  indikator_tbc_positif: boolean;
  hasPendingAnnualScreening: boolean;
  pendingForms?: string[];
  pendingForm: string | null;
  activeQueue: {
    id: string;
    nomor_antrean: number;
    receiptNumber: string;
    status: string;
  } | null;
  isBulanLalu?: boolean;
  petugasPendaftaranNama?: string | null;
  pencatatNamaSnapshot?: string | null;
  pengeditNamaSnapshot?: string | null;
  pengeditModul?: string | null;
  diperbaruiPada?: string | null;
}

export type RiwayatPeriodeFilter = "HARI_INI" | "MTD" | "YTD" | "SEMUA";
export type RiwayatStatusKlinisFilter = "ALL" | "RUJUK" | "TBC" | "NORMAL";

export interface RiwayatSkriningK2Filter {
  tab?: "riwayat-hari-ini" | "arsip-k2" | "gabungan";
  search?: string;
  sasaran?: string; // "Bayi" | "Balita" | "Apras" | "Anak" | "Remaja" | "Ibu Hamil" | "Ibu Nifas" | "Ibu Menyusui"
  rw?: string;
  rt?: string;
  tanggalSelesai?: string; // YYYY-MM-DD
  periode?: RiwayatPeriodeFilter;
  status?: RiwayatStatusKlinisFilter;
  sort?: "baru-lama" | "lama-baru" | "A-Z" | "Z-A";
  limit?: number;
  page?: number;
}

export interface RiwayatSkriningK2Response {
  items: RiwayatSkriningK2Item[];
  total: number;
  hasMore: boolean;
}

/**
 * Mengambil riwayat skrining Meja Kluster 2 berdasarkan mode gabungan atau tab legacy dan filter.
 *
 * - Mode gabungan (default saat `tab` tidak dikirim / `"gabungan"`):
 *   menggabungkan Riwayat Hari Ini + Arsip K2 dalam satu query dengan filter `periode`
 *   (`HARI_INI` default | `MTD` | `YTD` | `SEMUA`), `tanggalSelesai` (prioritas di atas `periode`),
 *   dan `status` (`ALL` | `RUJUK` | `TBC` | `NORMAL`).
 * - Kompatibilitas mundur: `tab: "riwayat-hari-ini"` dan `tab: "arsip-k2"` tetap didukung penuh.
 */
export async function getRiwayatSkriningK2(
  filter: RiwayatSkriningK2Filter
): Promise<RiwayatSkriningK2Response> {
  // Jalankan pemulihan transisi terjadwal jika ada pergantian hari 00.00 / fallback 02.00 yang belum dieksekusi (§2.2, _Global/02.md §10.8, §17.2)
  try {
    const { recoverMissedScheduledTransitions } = await import("@/server/queue");
    await recoverMissedScheduledTransitions();
  } catch (err) {
    console.warn("recoverMissedScheduledTransitions warning:", err);
  }

  const operationalDate = getOperationalDate();
  const { year: currentYear, month: currentMonthOneBased } =
    getCalendarDateInJakarta(operationalDate);
  const currentMonth = currentMonthOneBased - 1;
  const startOfMonth = new Date(Date.UTC(currentYear, currentMonth, 1));
  const startOfYear = new Date(Date.UTC(currentYear, 0, 1));
  const limit = Math.max(1, Math.min(filter.limit ?? 16, 100));
  const page = Math.max(1, filter.page ?? 1);
  const skip = (page - 1) * limit;
  const hasTanggalSelesai = Boolean(filter.tanggalSelesai && filter.tanggalSelesai.trim() !== "");

  // 1. Kondisi filter tanggal
  let dateCondition: Prisma.hasil_skriningWhereInput = {};
  if (filter.tab === "riwayat-hari-ini") {
    dateCondition = { tanggal_kunjungan: operationalDate };
  } else if (filter.tab === "arsip-k2") {
    if (hasTanggalSelesai) {
      dateCondition = { tanggal_kunjungan: { lt: operationalDate } };
    } else if (filter.periode === "HARI_INI") {
      dateCondition = { tanggal_kunjungan: operationalDate };
    } else if (filter.periode === "MTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfMonth, lt: operationalDate } };
    } else if (filter.periode === "YTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfYear, lt: operationalDate } };
    } else {
      dateCondition = { tanggal_kunjungan: { lt: operationalDate } };
    }
  } else {
    // Mode gabungan: jika Tanggal Selesai diisi, prioritaskan Tanggal Selesai tanpa membatasi hari ini/arsip
    if (hasTanggalSelesai) {
      dateCondition = {};
    } else if (filter.periode === "MTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfMonth, lte: operationalDate } };
    } else if (filter.periode === "YTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfYear, lte: operationalDate } };
    } else if (filter.periode === "SEMUA") {
      dateCondition = {};
    } else {
      // Default mode gabungan: Hari Ini
      dateCondition = { tanggal_kunjungan: operationalDate };
    }
  }

  // 2. Kondisi filter kategori form K2 utama
  const formCondition: Prisma.hasil_skriningWhereInput = {
    kategori_form_skrining: { in: [...K2_PRIMARY_FORMS] },
  };

  // Kondisi filter sasaran spesifik Kluster 2 (Bayi, Balita, Apras, Anak, Remaja, Ibu Hamil, Ibu Nifas, Ibu Menyusui)
  let sasaranCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.sasaran && filter.sasaran.trim() !== "" && filter.sasaran !== "ALL") {
    const sTrimmed = filter.sasaran.trim();
    if (sTrimmed === "Ibu Nifas/Menyusui") {
      sasaranCondition = {
        riwayat_pendaftaran: {
          sasaran_saat_daftar: { in: ["Ibu Nifas", "Ibu Menyusui"] },
        },
      };
    } else if (sTrimmed === "Bayi/Balita/Apras") {
      sasaranCondition = {
        riwayat_pendaftaran: {
          sasaran_saat_daftar: { in: ["Bayi", "Balita", "Apras"] },
        },
      };
    } else if (sTrimmed === "Anak/Remaja") {
      sasaranCondition = {
        riwayat_pendaftaran: {
          sasaran_saat_daftar: { in: ["Anak", "Remaja"] },
        },
      };
    } else {
      sasaranCondition = {
        riwayat_pendaftaran: {
          sasaran_saat_daftar: {
            equals: sTrimmed,
            mode: "insensitive",
          },
        },
      };
    }
  }

  // 3. Kondisi filter search (startsWith case-insensitive untuk nama, partial search untuk nik atau no_kk)
  let searchCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.search && filter.search.trim() !== "") {
    const q = filter.search.trim();
    const isPureDigits = /^\d+$/.test(q);
    if (isPureDigits) {
      searchCondition = {
        master_warga: {
          OR: [
            { nik: { contains: q } },
            { no_kk: { contains: q } },
            { nama: { contains: q, mode: "insensitive" } },
          ],
        },
      };
    } else {
      searchCondition = {
        master_warga: {
          OR: [
            { nama: { startsWith: q, mode: "insensitive" } },
            { nik: { contains: q } },
            { no_kk: { contains: q } },
          ],
        },
      };
    }
  }

  // 4. Kondisi filter RW & RT presisi
  let rwCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.rw?.trim() || filter.rt?.trim()) {
    const { buildExactRtRwFieldFilter } = await import("@/server/wilayah");
    const wargaRtRw = buildExactRtRwFieldFilter("rt_rw", filter.rw, filter.rt);
    const riwayatRtRw = buildExactRtRwFieldFilter(
      "rt_rw_saat_daftar",
      filter.rw,
      filter.rt,
    );
    if (wargaRtRw && riwayatRtRw) {
      rwCondition = {
        OR: [
          { master_warga: wargaRtRw as Prisma.master_wargaWhereInput },
          { riwayat_pendaftaran: riwayatRtRw as Prisma.riwayat_pendaftaranWhereInput },
        ],
      };
    }
  }

  // 5. Kondisi filter tanggal selesai (prioritas atas periode pada mode gabungan maupun arsip-k2)
  let tanggalSelesaiCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.tab !== "riwayat-hari-ini" && hasTanggalSelesai) {
    const parts = filter.tanggalSelesai!.trim().split("-");
    if (parts.length === 3) {
      const y = Number(parts[0]);
      const m = Number(parts[1]);
      const d = Number(parts[2]);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        // Asia/Jakarta adalah UTC+7 (_Global/02.md §17.1)
        const startOfDay = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 7 * 60 * 60 * 1000);
        const endOfDay = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 7 * 60 * 60 * 1000);
        tanggalSelesaiCondition = {
          riwayat_pendaftaran: {
            waktu_selesai: {
              gte: startOfDay,
              lte: endOfDay,
            },
          },
        };
      }
    }
  }

  // 6. Kondisi filter status klinis
  let statusCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.status === "RUJUK") {
    statusCondition = { kesimpulan_rujukan: true };
  } else if (filter.status === "TBC") {
    statusCondition = { indikator_tbc_positif: true };
  } else if (filter.status === "NORMAL") {
    statusCondition = { kesimpulan_rujukan: false, indikator_tbc_positif: false };
  }

  const andConditions: Prisma.hasil_skriningWhereInput[] = [dateCondition, formCondition];
  if (sasaranCondition) andConditions.push(sasaranCondition);
  if (searchCondition) andConditions.push(searchCondition);
  if (rwCondition) andConditions.push(rwCondition);
  if (tanggalSelesaiCondition) andConditions.push(tanggalSelesaiCondition);
  if (statusCondition) andConditions.push(statusCondition);

  const whereClause: Prisma.hasil_skriningWhereInput = {
    AND: andConditions,
  };

  // 7. Sorting deterministik (§2.6)
  let orderBy: Prisma.hasil_skriningOrderByWithRelationInput[] = [
    { tanggal_kunjungan: "desc" },
    { id: "desc" },
  ];
  if (filter.sort === "baru-lama") {
    // Jika sedang melakukan pencarian nama (prefix huruf/abjad), urutkan secara berurutan berdasarkan nama (A-Z)
    const isNameSearch = Boolean(filter.search && /[a-zA-Z]/.test(filter.search.trim()));
    if (isNameSearch) {
      orderBy = [
        { master_warga: { nama: "asc" } },
        { tanggal_kunjungan: "desc" },
        { id: "desc" },
      ];
    } else {
      orderBy = [{ tanggal_kunjungan: "desc" }, { id: "desc" }];
    }
  } else if (filter.sort === "lama-baru") {
    orderBy = [{ tanggal_kunjungan: "asc" }, { id: "asc" }];
  } else if (filter.sort === "A-Z") {
    orderBy = [{ master_warga: { nama: "asc" } }, { id: "desc" }];
  } else if (filter.sort === "Z-A") {
    orderBy = [{ master_warga: { nama: "desc" } }, { id: "desc" }];
  } else if (filter.search && /[a-zA-Z]/.test(filter.search.trim())) {
    orderBy = [
      { master_warga: { nama: "asc" } },
      { tanggal_kunjungan: "desc" },
      { id: "desc" },
    ];
  }

  const [total, records] = await Promise.all([
    prisma.hasil_skrining.count({ where: whereClause }),
    prisma.hasil_skrining.findMany({
      where: whereClause,
      include: {
        master_warga: {
          select: {
            id: true,
            nama: true,
            nik: true,
            no_kk: true,
            jenis_kelamin: true,
            tanggal_lahir: true,
            tanggal_meninggal: true,
            status_medis: true,
            status_keaktifan_warga: true,
            rt_rw: true,
          },
        },
        riwayat_pendaftaran: {
          select: {
            id: true,
            sasaran_saat_daftar: true,
            waktu_selesai: true,
            status_antrean: true,
            petugas_nama_snapshot: true,
          },
        },
      },
      orderBy,
      take: limit,
      skip,
    }),
  ]);

  if (records.length === 0) {
    return { items: [], total, hasMore: false };
  }

  // 8. Evaluasi Kewajiban Tahunan selaras penuh dengan cekKewajibanSkriningTahunanK2
  // (hanya warga AKTIF, perempuan, status_medis aktif saat ini, dan rentang usia sesuai aturanAktif)
  const aturanAktifListK2 = await getAturanStatusUsiaAktif();
  const eligibleWargaIdSet = new Set<number>();
  for (const r of records) {
    const { eligible } = isWargaEligibleK2Annual(
      {
        status_keaktifan_warga: r.master_warga.status_keaktifan_warga as string,
        jenis_kelamin: r.master_warga.jenis_kelamin as string,
        status_medis: r.master_warga.status_medis as string | null,
        tanggal_lahir: r.master_warga.tanggal_lahir,
        tanggal_meninggal: r.master_warga.tanggal_meninggal,
      },
      aturanAktifListK2,
    );
    if (eligible) {
      eligibleWargaIdSet.add(r.master_warga.id);
    }
  }
  const eligibleWargaIds = Array.from(eligibleWargaIdSet);

  // Query penyelesaian Form Kesehatan Jiwa pada tahun berjalan (WIB) untuk warga eligible
  const awalTahun = new Date(Date.UTC(currentYear, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(currentYear + 1, 0, 1));

  const completedKj =
    eligibleWargaIds.length > 0
      ? await prisma.hasil_skrining.findMany({
        where: {
          warga_id: { in: eligibleWargaIds },
          kategori_form_skrining: "Form Kesehatan Jiwa",
          tanggal_kunjungan: {
            gte: awalTahun,
            lt: awalTahunBerikutnya,
          },
        },
        select: { warga_id: true },
      })
      : [];

  const completedWargaIdSet = new Set(completedKj.map((c) => c.warga_id));

  // 9. Cek status antrean aktif di Meja Kluster 2 hari ini untuk aksi Skrining (§2.8)
  const riwayatPendaftaranIds = records.map((r) => r.riwayat_pendaftaran_id);
  const wargaIds = records.map((r) => r.master_warga.id);
  const activeQueues = await prisma.antrean.findMany({
    where: {
      kategori: "KLUSTER_2",
      tanggal_operasional: operationalDate,
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
      OR: [
        { riwayat_pendaftaran_id: { in: riwayatPendaftaranIds } },
        { riwayat_pendaftaran: { warga_id: { in: wargaIds } } },
      ],
    },
    select: {
      id: true,
      nomor_antrean: true,
      status: true,
      riwayat_pendaftaran_id: true,
      riwayat_pendaftaran: {
        select: { warga_id: true },
      },
    },
  });

  const activeQueueByRpMap = new Map<number, (typeof activeQueues)[0]>();
  const activeQueueByWargaMap = new Map<number, (typeof activeQueues)[0]>();
  for (const q of activeQueues) {
    if (q.riwayat_pendaftaran_id !== null) {
      activeQueueByRpMap.set(q.riwayat_pendaftaran_id, q);
    }
    if (q.riwayat_pendaftaran?.warga_id) {
      activeQueueByWargaMap.set(q.riwayat_pendaftaran.warga_id, q);
    }
  }

  // 10. Susun item hasil
  const items: RiwayatSkriningK2Item[] = records.map((r) => {
    const visitCal = getCalendarDateInJakarta(r.tanggal_kunjungan);
    const isCurrentCalendarYear = visitCal.year === currentYear;
    const isEligible = eligibleWargaIdSet.has(r.master_warga.id);
    const hasPendingAnnualScreening =
      isCurrentCalendarYear && isEligible && !completedWargaIdSet.has(r.master_warga.id);

    const activeQ =
      activeQueueByRpMap.get(r.riwayat_pendaftaran_id) ??
      activeQueueByWargaMap.get(r.master_warga.id);
    const activeQueueInfo = activeQ
      ? {
        id: activeQ.id,
        nomor_antrean: activeQ.nomor_antrean,
        receiptNumber: formatQueueNumber("KLUSTER_2", activeQ.nomor_antrean),
        status: activeQ.status,
      }
      : null;

    const isBulanLalu =
      visitCal.year < currentYear ||
      (visitCal.year === currentYear && visitCal.month < currentMonthOneBased);

    return {
      id: r.riwayat_pendaftaran.id,
      hasilSkriningId: r.id,
      wargaId: r.master_warga.id,
      nama: r.master_warga.nama,
      nik: r.master_warga.nik,
      no_kk: r.master_warga.no_kk,
      jenis_kelamin: r.master_warga.jenis_kelamin as string,
      tanggal_lahir: r.master_warga.tanggal_lahir.toISOString().slice(0, 10),
      rt_rw: r.master_warga.rt_rw,
      sasaran_saat_daftar: r.riwayat_pendaftaran.sasaran_saat_daftar,
      waktu_selesai: r.riwayat_pendaftaran.waktu_selesai
        ? r.riwayat_pendaftaran.waktu_selesai.toISOString()
        : null,
      tanggal_kunjungan: r.tanggal_kunjungan.toISOString().slice(0, 10),
      kategori_form_skrining: r.kategori_form_skrining,
      payload_jawaban: (r.payload_jawaban ?? {}) as Record<string, unknown>,
      kesimpulan_rujukan: r.kesimpulan_rujukan,
      indikator_tbc_positif: r.indikator_tbc_positif,
      hasPendingAnnualScreening,
      pendingForms: hasPendingAnnualScreening ? ["Form Kesehatan Jiwa"] : [],
      pendingForm: hasPendingAnnualScreening ? "Form Kesehatan Jiwa" : null,
      activeQueue: activeQueueInfo,
      isBulanLalu,
      petugasPendaftaranNama: r.riwayat_pendaftaran.petugas_nama_snapshot ?? null,
      pencatatNamaSnapshot: r.pencatat_nama_snapshot ?? null,
      pengeditNamaSnapshot: r.pengedit_nama_snapshot ?? null,
      pengeditModul: r.pengedit_modul ?? null,
      diperbaruiPada: r.diperbarui_pada ? r.diperbarui_pada.toISOString() : null,
    };
  });

  return {
    items,
    total,
    hasMore: skip + items.length < total,
  };
}

export interface KunjunganFormItem {
  hasilSkriningId: number;
  riwayatPendaftaranId: number;
  tanggalKunjungan: string;
  waktuSelesai: string | null;
  waktuDaftar: string | null;
  sasaranSaatDaftar: string | null;
  payloadJawaban: Record<string, unknown>;
  kesimpulanRujukan: boolean;
  indikatorTbcPositif: boolean;
  petugasPendaftaranNama: string | null;
  pencatatKaderId: number | null;
  pencatatNamaSnapshot: string | null;
  pengeditKaderId: number | null;
  pengeditNamaSnapshot: string | null;
  pengeditModul: string | null;
  diperbaruiPada: string | null;
}

/**
 * §4.1 & §4.2 — Mengambil daftar riwayat kunjungan warga untuk Jenis Form Skrining yang sama.
 * Digunakan untuk navigasi pagination di sudut kanan atas modal Detail / Edit.
 */
export async function getRiwayatKunjunganPerForm(
  wargaId: number,
  kategoriForm: string,
  options?: { originCluster?: "KLUSTER_2" | "KLUSTER_3" },
): Promise<KunjunganFormItem[]> {
  const records = await prisma.hasil_skrining.findMany({
    where: {
      warga_id: wargaId,
      kategori_form_skrining: kategoriForm,
    },
    include: {
      riwayat_pendaftaran: {
        select: {
          waktu_selesai: true,
          waktu_daftar: true,
          sasaran_saat_daftar: true,
          petugas_nama_snapshot: true,
          hasil_skrining: {
            select: { kategori_form_skrining: true },
          },
          antrean: {
            select: { kategori: true },
          },
        },
      },
    },
    orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
  });

  const filteredRecords =
    options?.originCluster && kategoriForm === "Form Kesehatan Jiwa"
      ? records.filter(
          (r) =>
            resolveHasilSkriningOriginCluster({
              kategori_form_skrining: r.kategori_form_skrining,
              sesi_kehamilan_id: r.sesi_kehamilan_id,
              riwayat_pendaftaran: r.riwayat_pendaftaran,
            }) === options.originCluster,
        )
      : records;

  return filteredRecords.map((r) => ({
    hasilSkriningId: r.id,
    riwayatPendaftaranId: r.riwayat_pendaftaran_id,
    tanggalKunjungan: r.tanggal_kunjungan.toISOString().slice(0, 10),
    waktuSelesai: r.riwayat_pendaftaran?.waktu_selesai?.toISOString() ?? null,
    waktuDaftar: r.riwayat_pendaftaran?.waktu_daftar?.toISOString() ?? null,
    sasaranSaatDaftar: r.riwayat_pendaftaran?.sasaran_saat_daftar ?? null,
    payloadJawaban: (r.payload_jawaban ?? {}) as Record<string, unknown>,
    kesimpulanRujukan: r.kesimpulan_rujukan,
    indikatorTbcPositif: r.indikator_tbc_positif,
    petugasPendaftaranNama: r.riwayat_pendaftaran?.petugas_nama_snapshot ?? null,
    pencatatKaderId: r.pencatat_kader_id ?? null,
    pencatatNamaSnapshot: r.pencatat_nama_snapshot ?? null,
    pengeditKaderId: r.pengedit_kader_id ?? null,
    pengeditNamaSnapshot: r.pengedit_nama_snapshot ?? null,
    pengeditModul: r.pengedit_modul ?? null,
    diperbaruiPada: r.diperbarui_pada ? r.diperbarui_pada.toISOString() : null,
  }));
}

/**
 * §2.9, §3.7 — Memperbarui data hasil skrining (aksi Edit) dengan validasi backend.
 *
 * Menerapkan:
 *   - Pembatasan periode laporan dan aturan immutability (§3.7, _Global/03.md §17.2).
 *   - Mempertahankan field identitas absolut dan locked.
 *   - Evaluasi ulang kesimpulan_rujukan dan indikator_tbc_positif secara server-side.
 *   - Pencatatan log aktivitas audit snapshot.
 */
export async function updateHasilSkriningK2(
  hasilSkriningId: number,
  updatedFields: Record<string, unknown>,
  namaAktor: string,
  jabatanAktor: string = "Meja Kluster 2",
  options?: { pengeditKaderId?: number | null },
): Promise<{ success: boolean; kesimpulanRujukan: boolean; indikatorTbcPositif: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.hasil_skrining.findUniqueOrThrow({
      where: { id: hasilSkriningId },
      include: {
        master_warga: {
          select: {
            id: true,
            nama: true,
            tanggal_lahir: true,
            tanggal_meninggal: true,
            status_medis: true,
            jenis_kelamin: true,
          },
        },
        riwayat_pendaftaran: {
          select: {
            id: true,
            tanggal_pendaftaran: true,
            sasaran_saat_daftar: true,
            hasil_skrining: { select: { kategori_form_skrining: true } },
            antrean: { select: { kategori: true } },
          },
        },
      },
    });

    // Validasi Otoritas Meja Kluster 2 (K2_PRIMARY_FORMS + Form Kesehatan Jiwa asal K2)
    if (!CANONICAL_K2_FORMS.includes(existing.kategori_form_skrining as (typeof CANONICAL_K2_FORMS)[number])) {
      throw new Error(
        `Kategori form "${existing.kategori_form_skrining}" tidak berada dalam kewenangan Meja Kluster 2.`
      );
    }

    if (
      jabatanAktor !== "Bidan" &&
      existing.kategori_form_skrining === "Form Kesehatan Jiwa" &&
      resolveHasilSkriningOriginCluster({
        kategori_form_skrining: existing.kategori_form_skrining,
        sesi_kehamilan_id: existing.sesi_kehamilan_id,
        riwayat_pendaftaran: existing.riwayat_pendaftaran,
      }) !== "KLUSTER_2"
    ) {
      throw new Error(
        "Record Form Kesehatan Jiwa ini berasal dari Meja Kluster 3 dan tidak dapat diubah oleh Meja Kluster 2.",
      );
    }

    // §3.7 & _Global/03.md §17.2 — Pembatasan berdasarkan periode laporan dan aturan immutability
    const visitDate = existing.tanggal_kunjungan;
    const now = new Date();
    const { year: visitYear, month: visitMonth } = getCalendarDateInJakarta(visitDate);
    const { year: currentYear, month: currentMonth } = getCalendarDateInJakarta(now);
    const isPastPeriod = visitYear < currentYear || (visitYear === currentYear && visitMonth < currentMonth);

    if (isPastPeriod) {
      throw new Error(
        "Record hasil skrining pada periode laporan yang telah berlalu bersifat tetap (immutable) dan tidak dapat diubah."
      );
    }

    const LOCKED_KEYS = [
      "usia",
      "usia_bulan",
      "nama",
      "nik",
      "no_kk",
      "tanggal_lahir",
      "jenis_kelamin",
      "rt_rw",
      "berat_badan_lahir",
      "tinggi_badan_lahir",
      "anak_ke",
      "tanggal_bersalin",
      "waktu_ke_posyandu",
    ];

    const safeUpdatedFields = sanitizeUpdatedFields(
      existing.kategori_form_skrining,
      updatedFields,
      LOCKED_KEYS,
    );

    const currentPayload = (existing.payload_jawaban ?? {}) as Record<string, unknown>;
    const mergedPayload: Record<string, unknown> = {
      ...currentPayload,
      ...safeUpdatedFields,
    };

    for (const key of LOCKED_KEYS) {
      if (currentPayload[key] !== undefined) {
        mergedPayload[key] = currentPayload[key];
      } else {
        delete mergedPayload[key];
      }
    }

    // Pastikan field snapshot usia tidak tertimpa nilai ilegal
    if (existing.kategori_form_skrining === "Form Bayi/Balita/Apras") {
      mergedPayload.usia_bulan = currentPayload.usia_bulan;
      mergedPayload.usia = currentPayload.usia;
    } else {
      mergedPayload.usia = currentPayload.usia;
    }

    // Evaluasi ulang kesimpulan rujukan & TBC sesuai jenis form
    let kesimpulanRujukan = existing.kesimpulan_rujukan;
    let indikatorTbcPositif = existing.indikator_tbc_positif;

    if (existing.kategori_form_skrining === "Form Bayi/Balita/Apras") {
      const res = evaluasiKesimpulanRujukanBayiBalitaApras(mergedPayload);
      kesimpulanRujukan = res.kesimpulanRujukan;
      indikatorTbcPositif = res.indikatorTbcPositif;
    } else if (existing.kategori_form_skrining === "Form Anak/Remaja") {
      const res = evaluasiKesimpulanRujukanAnakRemaja(mergedPayload);
      kesimpulanRujukan = res.kesimpulanRujukan;
      indikatorTbcPositif = res.indikatorTbcPositif;
    } else if (existing.kategori_form_skrining === "Form Ibu Hamil") {
      const res = evaluasiKesimpulanRujukanIbuHamil(mergedPayload);
      kesimpulanRujukan = res.kesimpulanRujukan;
      indikatorTbcPositif = res.indikatorTbcPositif;
    } else if (existing.kategori_form_skrining === "Form Ibu Nifas/Menyusui") {
      const res = evaluasiKesimpulanRujukanIbuNifasMenyusui(mergedPayload);
      kesimpulanRujukan = res.kesimpulanRujukan;
      indikatorTbcPositif = res.indikatorTbcPositif;
    } else if (existing.kategori_form_skrining === "Form Kesehatan Jiwa") {
      const res = evaluasiKesimpulanRujukanKesehatanJiwa(mergedPayload);
      kesimpulanRujukan = res.kesimpulanRujukan;
    }

    await tx.hasil_skrining.update({
      where: { id: hasilSkriningId },
      data: {
        payload_jawaban: mergedPayload as Prisma.InputJsonValue,
        kesimpulan_rujukan: kesimpulanRujukan,
        indikator_tbc_positif: indikatorTbcPositif,
        pengedit_kader_id:
          jabatanAktor === "Bidan" ? null : (options?.pengeditKaderId ?? null),
        pengedit_nama_snapshot: namaAktor.trim().slice(0, 100),
        pengedit_modul: jabatanAktor.trim().slice(0, 50),
        diperbarui_pada: new Date(),
      },
    });

    return {
      success: true,
      kesimpulanRujukan,
      indikatorTbcPositif,
      kategoriForm: existing.kategori_form_skrining,
      wargaNama: existing.master_warga.nama,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  // Catat log aktivitas di luar transaksi agar tidak menghasilkan log hantu saat rollback
  await recordLogAktivitas({
    kategori_aktivitas: "Data Warga",
    jenis_ikon_status: "Info",
    nama_aktor_snapshot: namaAktor,
    jabatan_aktor_snapshot: jabatanAktor,
    deskripsi_aktivitas: `Pembaruan data hasil skrining (${result.kategoriForm}) warga ${result.wargaNama}`,
  });

  return {
    success: result.success,
    kesimpulanRujukan: result.kesimpulanRujukan,
    indikatorTbcPositif: result.indikatorTbcPositif,
  };
}

export interface ValidasiAksiSkriningK2Result {
  hasPendingAnnualScreening: boolean;
  canOpenForm: boolean;
  conflictMessage?: string;
  antreanId: string | null;
  nomorAntrean: number | null;
  receiptNumber: string | null;
  statusAntrean: string | null;
  pendingForm: string | null;
  nama: string;
  nik: string;
  sasaran: string;
}

/**
 * §2.8 & §7.1 — Validasi server-side Aksi "Skrining" Meja Kluster 2.
 *
 * - Memverifikasi kewajiban tahunan belum tuntas berdasarkan cekKewajibanSkriningTahunanK2.
 * - Memverifikasi apakah antrean warga saat ini berstatus Dipanggil atau Sedang Diperiksa.
 * - Jika status Dipanggil/Sedang Diperiksa -> canOpenForm = true, antreanId disertakan.
 * - Jika status antrean tidak memenuhi -> canOpenForm = false, tombol hanya membuka pengingat (§2.8).
 */
export async function validasiAksiSkriningK2(
  wargaId: number,
  riwayatPendaftaranId?: number
): Promise<ValidasiAksiSkriningK2Result> {
  const operationalDate = getOperationalDate();

  const warga = await prisma.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      nama: true,
      nik: true,
      tanggal_lahir: true,
      tanggal_meninggal: true,
      status_medis: true,
      jenis_kelamin: true,
    },
  });

  const aturanAktif = await getAturanStatusUsiaAktif();
  const rawSm = warga.status_medis as string | null;
  const sm = normalizeStatusMedisValue(rawSm);
  const jk = normalizeJenisKelaminValue(warga.jenis_kelamin as string);
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    sm,
    jk,
    aturanAktif,
  );

  // 1. Evaluasi kewajiban tahunan backend (Source of truth hasil_skrining + eligibility)
  const kewajiban = await cekKewajibanSkriningTahunanK2(wargaId);

  // 2. Evaluasi status antrean aktif di Meja Kluster 2 untuk semua warga
  const activeQueueOnDesk = await prisma.antrean.findFirst({
    where: {
      kategori: "KLUSTER_2",
      tanggal_operasional: operationalDate,
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    select: {
      id: true,
      nomor_antrean: true,
      status: true,
      riwayat_pendaftaran: {
        select: {
          warga_id: true,
          master_warga: { select: { nama: true } },
        }
      }
    },
  });

  // Target queue untuk Warga A
  const targetQueue = await prisma.antrean.findFirst({
    where: {
      kategori: "KLUSTER_2",
      tanggal_operasional: operationalDate,
      OR: [
        ...(riwayatPendaftaranId ? [{ riwayat_pendaftaran_id: riwayatPendaftaranId }] : []),
        { riwayat_pendaftaran: { warga_id: wargaId } },
      ],
    },
    orderBy: { diperbarui_pada: 'desc' },
    select: {
      id: true,
      nomor_antrean: true,
      status: true,
    },
  });

  // Jika meja sedang melayani warga lain
  if (activeQueueOnDesk && activeQueueOnDesk.riwayat_pendaftaran?.warga_id !== wargaId) {
    return {
      hasPendingAnnualScreening: kewajiban.hasPendingAnnualScreening,
      canOpenForm: false,
      conflictMessage: `Meja saat ini sedang memanggil/memeriksa ${activeQueueOnDesk.riwayat_pendaftaran?.master_warga.nama ?? 'warga lain'}. Harap selesaikan pemeriksaan ${activeQueueOnDesk.riwayat_pendaftaran?.master_warga.nama ?? 'warga tersebut'} terlebih dahulu sebelum melayani skrining susulan ${warga.nama}.`,
      antreanId: null,
      nomorAntrean: null,
      receiptNumber: null,
      statusAntrean: null,
      pendingForm: kewajiban.pendingForms[0] ?? null,
      nama: warga.nama,
      nik: warga.nik,
      sasaran: derived.sasaran_individu,
    };
  }

  const isTargetQueueActive =
    targetQueue !== null &&
    (targetQueue.status === status_antrean.DIPANGGIL ||
      targetQueue.status === status_antrean.SEDANG_DIPERIKSA);
  const canOpenForm = kewajiban.hasPendingAnnualScreening && isTargetQueueActive;

  return {
    hasPendingAnnualScreening: kewajiban.hasPendingAnnualScreening,
    canOpenForm,
    antreanId: isTargetQueueActive ? targetQueue.id : null,
    nomorAntrean: targetQueue?.nomor_antrean ?? null,
    receiptNumber: targetQueue ? formatQueueNumber("KLUSTER_2", targetQueue.nomor_antrean) : null,
    statusAntrean: targetQueue?.status ?? null,
    pendingForm: kewajiban.pendingForms[0] ?? null,
    nama: warga.nama,
    nik: warga.nik,
    sasaran: derived.sasaran_individu,
  };
}

// ─── §7 & §8 — Riwayat Skrining & Kewajiban Tahunan Meja Kluster 3 ──────────

export interface RiwayatSkriningK3Item {
  id: number; // riwayat_pendaftaran.id
  hasilSkriningId: number;
  wargaId: number;
  nama: string;
  nik: string;
  no_kk: string | null;
  jenis_kelamin: string;
  tanggal_lahir: string;
  rt_rw: string;
  sasaran_saat_daftar: string;
  waktu_selesai: string | null;
  tanggal_kunjungan: string;
  kategori_form_skrining: string;
  payload_jawaban: Record<string, unknown>;
  kesimpulan_rujukan: boolean;
  indikator_tbc_positif: boolean;
  hasPendingAnnualScreening: boolean;
  pendingForms: string[];
  pendingForm: string | null;
  activeQueue: {
    id: string;
    nomor_antrean: number;
    receiptNumber: string;
    status: string;
  } | null;
  isBulanLalu?: boolean;
  petugasPendaftaranNama?: string | null;
  pencatatNamaSnapshot?: string | null;
  pengeditNamaSnapshot?: string | null;
  pengeditModul?: string | null;
  diperbaruiPada?: string | null;
}

export interface RiwayatSkriningK3Filter {
  tab?: "riwayat-hari-ini" | "arsip-k3" | "gabungan";
  search?: string;
  sasaran?: string; // "ALL" | "Dewasa" | "Lansia"
  rw?: string;
  rt?: string;
  tanggalSelesai?: string; // YYYY-MM-DD
  periode?: RiwayatPeriodeFilter;
  status?: RiwayatStatusKlinisFilter;
  sort?: "baru-lama" | "lama-baru" | "A-Z" | "Z-A";
  limit?: number;
  page?: number;
}

export interface RiwayatSkriningK3Response {
  items: RiwayatSkriningK3Item[];
  total: number;
  hasMore: boolean;
}

export const CANONICAL_K3_FORMS = [
  "Form Dewasa/Lansia",
  "Form Kesehatan Jiwa",
  "Form SKILAS",
  "Form AKS",
] as const;

/**
 * Mengambil riwayat skrining Meja Kluster 3 berdasarkan mode gabungan atau tab legacy dan filter.
 *
 * - Mode gabungan (default saat `tab` tidak dikirim / `"gabungan"`):
 *   menggabungkan Riwayat Hari Ini + Arsip K3 dalam satu query dengan filter `periode`
 *   (`HARI_INI` default | `MTD` | `YTD` | `SEMUA`), `tanggalSelesai` (prioritas di atas `periode`),
 *   dan `status` (`ALL` | `RUJUK` | `TBC` | `NORMAL`).
 * - Kompatibilitas mundur: `tab: "riwayat-hari-ini"` dan `tab: "arsip-k3"` tetap didukung penuh.
 * - Baris `Form Kesehatan Jiwa` yang memiliki form utama K2 pada `riwayat_pendaftaran` yang sama
 *   tidak ditampilkan sebagai kartu standalone di K3.
 */
export async function getRiwayatSkriningK3(
  filter: RiwayatSkriningK3Filter
): Promise<RiwayatSkriningK3Response> {
  // Jalankan pemulihan transisi terjadwal jika ada pergantian hari 00.00 / fallback 02.00 yang belum dieksekusi (§3.1, §3.3)
  try {
    const { recoverMissedScheduledTransitions } = await import("@/server/queue");
    await recoverMissedScheduledTransitions();
  } catch (err) {
    console.warn("recoverMissedScheduledTransitions warning:", err);
  }

  const operationalDate = getOperationalDate();
  const { year: currentYear, month: currentMonthOneBased } =
    getCalendarDateInJakarta(operationalDate);
  const currentMonth = currentMonthOneBased - 1;
  const startOfMonth = new Date(Date.UTC(currentYear, currentMonth, 1));
  const startOfYear = new Date(Date.UTC(currentYear, 0, 1));
  const limit = Math.max(1, Math.min(filter.limit ?? 16, 100));
  const page = Math.max(1, filter.page ?? 1);
  const skip = (page - 1) * limit;
  const hasTanggalSelesai = Boolean(filter.tanggalSelesai && filter.tanggalSelesai.trim() !== "");

  // 1. Kondisi filter tanggal (§4.1, §4.2)
  let dateCondition: Prisma.hasil_skriningWhereInput = {};
  if (filter.tab === "riwayat-hari-ini") {
    dateCondition = { tanggal_kunjungan: operationalDate };
  } else if (filter.tab === "arsip-k3") {
    if (hasTanggalSelesai) {
      dateCondition = { tanggal_kunjungan: { lt: operationalDate } };
    } else if (filter.periode === "HARI_INI") {
      dateCondition = { tanggal_kunjungan: operationalDate };
    } else if (filter.periode === "MTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfMonth, lt: operationalDate } };
    } else if (filter.periode === "YTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfYear, lt: operationalDate } };
    } else {
      dateCondition = { tanggal_kunjungan: { lt: operationalDate } };
    }
  } else {
    // Mode gabungan: jika Tanggal Selesai diisi, prioritaskan Tanggal Selesai tanpa membatasi hari ini/arsip
    if (hasTanggalSelesai) {
      dateCondition = {};
    } else if (filter.periode === "MTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfMonth, lte: operationalDate } };
    } else if (filter.periode === "YTD") {
      dateCondition = { tanggal_kunjungan: { gte: startOfYear, lte: operationalDate } };
    } else if (filter.periode === "SEMUA") {
      dateCondition = {};
    } else {
      // Default mode gabungan: Hari Ini
      dateCondition = { tanggal_kunjungan: operationalDate };
    }
  }

  // 2. Kondisi filter kategori form K3 canonical (§1.2, §4.1, §14.1)
  // Cegah kebocoran baris `Form Kesehatan Jiwa` yang berada satu riwayat_pendaftaran dengan form utama K2.
  const formCondition: Prisma.hasil_skriningWhereInput = {
    OR: [
      { kategori_form_skrining: "Form Dewasa/Lansia" },
      {
        kategori_form_skrining: "Form Kesehatan Jiwa",
        riwayat_pendaftaran: {
          hasil_skrining: {
            none: {
              kategori_form_skrining: {
                in: ["Form Dewasa/Lansia", ...K2_PRIMARY_FORMS],
              },
            },
          },
        },
      },
      {
        kategori_form_skrining: "Form SKILAS",
        riwayat_pendaftaran: {
          hasil_skrining: {
            none: {
              kategori_form_skrining: { in: ["Form Dewasa/Lansia", "Form Kesehatan Jiwa"] },
            },
          },
        },
      },
      {
        kategori_form_skrining: "Form AKS",
        riwayat_pendaftaran: {
          hasil_skrining: {
            none: {
              kategori_form_skrining: { in: ["Form Dewasa/Lansia", "Form Kesehatan Jiwa", "Form SKILAS"] },
            },
          },
        },
      },
    ],
  };

  // 3. Kondisi filter sasaran (Dewasa / Lansia) (§5.2)
  let sasaranCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.sasaran === "Dewasa") {
    sasaranCondition = {
      riwayat_pendaftaran: {
        sasaran_saat_daftar: "Dewasa",
      },
    };
  } else if (filter.sasaran === "Lansia") {
    sasaranCondition = {
      riwayat_pendaftaran: {
        sasaran_saat_daftar: "Lansia",
      },
    };
  }

  // 4. Kondisi filter search (startsWith case-insensitive untuk nama, partial search untuk nik atau no_kk) (§5.1, _Global/03.md §6.1)
  let searchCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.search && filter.search.trim() !== "") {
    const q = filter.search.trim();
    const isPureDigits = /^\d+$/.test(q);
    if (isPureDigits) {
      searchCondition = {
        master_warga: {
          OR: [
            { nik: { contains: q } },
            { no_kk: { contains: q } },
            { nama: { contains: q, mode: "insensitive" } },
          ],
        },
      };
    } else {
      searchCondition = {
        master_warga: {
          OR: [
            { nama: { startsWith: q, mode: "insensitive" } },
            { nik: { contains: q } },
            { no_kk: { contains: q } },
          ],
        },
      };
    }
  }

  // 5. Kondisi filter RW & RT presisi:
  let rwCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.rw?.trim() || filter.rt?.trim()) {
    const { buildExactRtRwFieldFilter } = await import("@/server/wilayah");
    const wargaRtRw = buildExactRtRwFieldFilter("rt_rw", filter.rw, filter.rt);
    const riwayatRtRw = buildExactRtRwFieldFilter(
      "rt_rw_saat_daftar",
      filter.rw,
      filter.rt,
    );
    if (wargaRtRw && riwayatRtRw) {
      rwCondition = {
        OR: [
          { master_warga: wargaRtRw as Prisma.master_wargaWhereInput },
          { riwayat_pendaftaran: riwayatRtRw as Prisma.riwayat_pendaftaranWhereInput },
        ],
      };
    }
  }

  // 6. Kondisi filter tanggal selesai (prioritas atas periode pada mode gabungan maupun arsip-k3)
  let tanggalSelesaiCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.tab !== "riwayat-hari-ini" && hasTanggalSelesai) {
    const parts = filter.tanggalSelesai!.trim().split("-");
    if (parts.length === 3) {
      const y = Number(parts[0]);
      const m = Number(parts[1]);
      const d = Number(parts[2]);
      if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
        // Asia/Jakarta adalah UTC+7
        const startOfDay = new Date(Date.UTC(y, m - 1, d, 0, 0, 0) - 7 * 60 * 60 * 1000);
        const endOfDay = new Date(Date.UTC(y, m - 1, d, 23, 59, 59, 999) - 7 * 60 * 60 * 1000);
        tanggalSelesaiCondition = {
          riwayat_pendaftaran: {
            waktu_selesai: {
              gte: startOfDay,
              lte: endOfDay,
            },
          },
        };
      }
    }
  }

  // 7. Kondisi filter status klinis
  let statusCondition: Prisma.hasil_skriningWhereInput | null = null;
  if (filter.status === "RUJUK") {
    statusCondition = { kesimpulan_rujukan: true };
  } else if (filter.status === "TBC") {
    statusCondition = { indikator_tbc_positif: true };
  } else if (filter.status === "NORMAL") {
    statusCondition = { kesimpulan_rujukan: false, indikator_tbc_positif: false };
  }

  const andConditions: Prisma.hasil_skriningWhereInput[] = [
    dateCondition,
    formCondition,
  ];
  if (sasaranCondition) andConditions.push(sasaranCondition);
  if (searchCondition) andConditions.push(searchCondition);
  if (rwCondition) andConditions.push(rwCondition);
  if (tanggalSelesaiCondition) andConditions.push(tanggalSelesaiCondition);
  if (statusCondition) andConditions.push(statusCondition);

  const whereClause: Prisma.hasil_skriningWhereInput = {
    AND: andConditions,
  };

  // 8. Sorting deterministik
  let orderBy: Prisma.hasil_skriningOrderByWithRelationInput[] = [
    { tanggal_kunjungan: "desc" },
    { id: "desc" },
  ];
  if (filter.sort === "baru-lama") {
    // Jika sedang melakukan pencarian nama (prefix huruf/abjad), urutkan secara berurutan berdasarkan nama (A-Z)
    const isNameSearch = Boolean(filter.search && /[a-zA-Z]/.test(filter.search.trim()));
    if (isNameSearch) {
      orderBy = [
        { master_warga: { nama: "asc" } },
        { tanggal_kunjungan: "desc" },
        { id: "desc" },
      ];
    } else {
      orderBy = [{ tanggal_kunjungan: "desc" }, { id: "desc" }];
    }
  } else if (filter.sort === "lama-baru") {
    orderBy = [{ tanggal_kunjungan: "asc" }, { id: "asc" }];
  } else if (filter.sort === "A-Z") {
    orderBy = [{ master_warga: { nama: "asc" } }, { id: "desc" }];
  } else if (filter.sort === "Z-A") {
    orderBy = [{ master_warga: { nama: "desc" } }, { id: "desc" }];
  } else if (filter.search && /[a-zA-Z]/.test(filter.search.trim())) {
    orderBy = [
      { master_warga: { nama: "asc" } },
      { tanggal_kunjungan: "desc" },
      { id: "desc" },
    ];
  }

  const [total, records] = await Promise.all([
    prisma.hasil_skrining.count({ where: whereClause }),
    prisma.hasil_skrining.findMany({
      where: whereClause,
      include: {
        master_warga: {
          select: {
            id: true,
            nama: true,
            nik: true,
            no_kk: true,
            jenis_kelamin: true,
            tanggal_lahir: true,
            tanggal_meninggal: true,
            status_medis: true,
            status_keaktifan_warga: true,
            rt_rw: true,
          },
        },
        riwayat_pendaftaran: {
          select: {
            id: true,
            sasaran_saat_daftar: true,
            waktu_selesai: true,
            status_antrean: true,
            petugas_nama_snapshot: true,
          },
        },
      },
      orderBy,
      take: limit,
      skip,
    }),
  ]);

  if (records.length === 0) {
    return { items: [], total, hasMore: false };
  }

  // 9. Evaluasi Kewajiban Tahunan K3 untuk warga yang dimuat (§8, §14.3, §15.2)
  const wargaIds = Array.from(new Set(records.map((r) => r.master_warga.id)));
  const awalTahun = new Date(Date.UTC(currentYear, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(currentYear + 1, 0, 1));

  const completedAnnualRecords =
    wargaIds.length > 0
      ? await prisma.hasil_skrining.findMany({
        where: {
          warga_id: { in: wargaIds },
          kategori_form_skrining: { in: ["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"] },
          tanggal_kunjungan: {
            gte: awalTahun,
            lt: awalTahunBerikutnya,
          },
        },
        select: { warga_id: true, kategori_form_skrining: true },
      })
      : [];

  const completedMap = new Map<number, Set<string>>();
  for (const c of completedAnnualRecords) {
    if (!completedMap.has(c.warga_id)) {
      completedMap.set(c.warga_id, new Set<string>());
    }
    completedMap.get(c.warga_id)!.add(c.kategori_form_skrining);
  }

  // 10. Cek status antrean aktif di Meja Kluster 3 hari ini untuk aksi Skrining (§13.1, §13.2)
  const riwayatPendaftaranIds = records.map((r) => r.riwayat_pendaftaran_id);
  const activeQueues = await prisma.antrean.findMany({
    where: {
      kategori: "KLUSTER_3",
      tanggal_operasional: operationalDate,
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
      OR: [
        { riwayat_pendaftaran_id: { in: riwayatPendaftaranIds } },
        { riwayat_pendaftaran: { warga_id: { in: wargaIds } } },
      ],
    },
    select: {
      id: true,
      nomor_antrean: true,
      status: true,
      riwayat_pendaftaran_id: true,
      riwayat_pendaftaran: {
        select: { warga_id: true },
      },
    },
  });

  const activeQueueByRpMap = new Map<number, (typeof activeQueues)[0]>();
  const activeQueueByWargaMap = new Map<number, (typeof activeQueues)[0]>();
  for (const q of activeQueues) {
    if (q.riwayat_pendaftaran_id !== null) {
      activeQueueByRpMap.set(q.riwayat_pendaftaran_id, q);
    }
    if (q.riwayat_pendaftaran?.warga_id) {
      activeQueueByWargaMap.set(q.riwayat_pendaftaran.warga_id, q);
    }
  }

  const aturanAktifListK3 = await getAturanStatusUsiaAktif();

  // 11. Susun item hasil
  const items: RiwayatSkriningK3Item[] = records.map((r) => {
    const visitCal = getCalendarDateInJakarta(r.tanggal_kunjungan);
    const isCurrentCalendarYear = visitCal.year === currentYear;
    const { forms: requiredForms, jenisKelamin: jk } = getK3RequiredAnnualForms(
      {
        status_keaktifan_warga: r.master_warga.status_keaktifan_warga as string,
        jenis_kelamin: r.master_warga.jenis_kelamin as string,
        status_medis: r.master_warga.status_medis as string | null,
        tanggal_lahir: r.master_warga.tanggal_lahir,
        tanggal_meninggal: r.master_warga.tanggal_meninggal,
      },
      aturanAktifListK3,
    );

    const completedSet = completedMap.get(r.master_warga.id) ?? new Set<string>();
    const pendingForms = isCurrentCalendarYear
      ? requiredForms.filter((f) => !completedSet.has(f))
      : [];
    const hasPendingAnnualScreening = pendingForms.length > 0;

    const activeQ =
      activeQueueByRpMap.get(r.riwayat_pendaftaran_id) ??
      activeQueueByWargaMap.get(r.master_warga.id);
    const activeQueueInfo = activeQ
      ? {
        id: activeQ.id,
        nomor_antrean: activeQ.nomor_antrean,
        receiptNumber: formatQueueNumber("KLUSTER_3", activeQ.nomor_antrean),
        status: activeQ.status,
      }
      : null;

    const isBulanLalu =
      visitCal.year < currentYear ||
      (visitCal.year === currentYear && visitCal.month < currentMonthOneBased);

    return {
      id: r.riwayat_pendaftaran.id,
      hasilSkriningId: r.id,
      wargaId: r.master_warga.id,
      nama: r.master_warga.nama,
      nik: r.master_warga.nik,
      no_kk: r.master_warga.no_kk,
      jenis_kelamin: jk,
      tanggal_lahir: r.master_warga.tanggal_lahir.toISOString().slice(0, 10),
      rt_rw: r.master_warga.rt_rw,
      sasaran_saat_daftar: r.riwayat_pendaftaran.sasaran_saat_daftar,
      waktu_selesai: r.riwayat_pendaftaran.waktu_selesai
        ? r.riwayat_pendaftaran.waktu_selesai.toISOString()
        : null,
      tanggal_kunjungan: r.tanggal_kunjungan.toISOString().slice(0, 10),
      kategori_form_skrining: r.kategori_form_skrining,
      payload_jawaban: (r.payload_jawaban ?? {}) as Record<string, unknown>,
      kesimpulan_rujukan: r.kesimpulan_rujukan,
      indikator_tbc_positif: r.indikator_tbc_positif,
      hasPendingAnnualScreening,
      pendingForms,
      pendingForm: pendingForms[0] ?? null,
      activeQueue: activeQueueInfo,
      isBulanLalu,
      petugasPendaftaranNama: r.riwayat_pendaftaran.petugas_nama_snapshot ?? null,
      pencatatNamaSnapshot: r.pencatat_nama_snapshot ?? null,
      pengeditNamaSnapshot: r.pengedit_nama_snapshot ?? null,
      pengeditModul: r.pengedit_modul ?? null,
      diperbaruiPada: r.diperbarui_pada ? r.diperbarui_pada.toISOString() : null,
    };
  });

  return {
    items,
    total,
    hasMore: skip + items.length < total,
  };
}

export interface ValidasiAksiSkriningK3Result {
  hasPendingAnnualScreening: boolean;
  canOpenForm: boolean;
  conflictMessage?: string;
  antreanId: string | null;
  nomorAntrean: number | null;
  receiptNumber: string | null;
  statusAntrean: string | null;
  pendingForms: string[];
  pendingForm: string | null;
  nama: string;
  nik: string;
  sasaran: string;
}

/**
 * §13, §14, §15 — Validasi server-side Aksi "Skrining" Meja Kluster 3.
 *
 * - Memverifikasi kewajiban tahunan belum tuntas berdasarkan cekKewajibanSkriningTahunanK3.
 * - Memverifikasi apakah antrean warga saat ini berstatus Dipanggil atau Sedang Diperiksa di Kluster 3.
 * - Jika status Dipanggil/Sedang Diperiksa -> canOpenForm = true, antreanId disertakan.
 * - Jika status antrean tidak memenuhi -> canOpenForm = false, tombol hanya membuka pengingat (§13.3).
 */
export async function validasiAksiSkriningK3(
  wargaId: number,
  riwayatPendaftaranId?: number
): Promise<ValidasiAksiSkriningK3Result> {
  const operationalDate = getOperationalDate();

  const warga = await prisma.master_warga.findUniqueOrThrow({
    where: { id: wargaId },
    select: {
      nama: true,
      nik: true,
      tanggal_lahir: true,
      tanggal_meninggal: true,
      jenis_kelamin: true,
    },
  });

  const aturanAktif = await getAturanStatusUsiaAktif();
  const jk = normalizeJenisKelaminValue(warga.jenis_kelamin as string);
  const derived = hitungDerivedWarga(
    warga.tanggal_lahir,
    warga.tanggal_meninggal,
    null,
    jk,
    aturanAktif,
  );

  // 1. Evaluasi kewajiban tahunan backend (Source of truth hasil_skrining + eligibility)
  const kewajiban = await cekKewajibanSkriningTahunanK3(wargaId);

  // 2. Evaluasi status antrean aktif di Meja Kluster 3 untuk semua warga
  const activeQueueOnDesk = await prisma.antrean.findFirst({
    where: {
      kategori: "KLUSTER_3",
      tanggal_operasional: operationalDate,
      status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
    },
    select: {
      id: true,
      nomor_antrean: true,
      status: true,
      riwayat_pendaftaran: {
        select: {
          warga_id: true,
          master_warga: { select: { nama: true } },
        }
      }
    },
  });

  // Target queue untuk Warga A
  const targetQueue = await prisma.antrean.findFirst({
    where: {
      kategori: "KLUSTER_3",
      tanggal_operasional: operationalDate,
      OR: [
        ...(riwayatPendaftaranId ? [{ riwayat_pendaftaran_id: riwayatPendaftaranId }] : []),
        { riwayat_pendaftaran: { warga_id: wargaId } },
      ],
    },
    orderBy: { diperbarui_pada: 'desc' },
    select: {
      id: true,
      nomor_antrean: true,
      status: true,
    },
  });

  // Jika meja sedang melayani warga lain
  if (activeQueueOnDesk && activeQueueOnDesk.riwayat_pendaftaran?.warga_id !== wargaId) {
    return {
      hasPendingAnnualScreening: kewajiban.hasPendingAnnualScreening,
      canOpenForm: false,
      conflictMessage: `Meja saat ini sedang memanggil/memeriksa ${activeQueueOnDesk.riwayat_pendaftaran?.master_warga.nama ?? 'warga lain'}. Harap selesaikan pemeriksaan ${activeQueueOnDesk.riwayat_pendaftaran?.master_warga.nama ?? 'warga tersebut'} terlebih dahulu sebelum melayani skrining susulan ${warga.nama}.`,
      antreanId: null,
      nomorAntrean: null,
      receiptNumber: null,
      statusAntrean: null,
      pendingForms: kewajiban.pendingForms,
      pendingForm: kewajiban.pendingForms[0] ?? null,
      nama: warga.nama,
      nik: warga.nik,
      sasaran: derived.sasaran_individu,
    };
  }

  const isTargetQueueActive =
    targetQueue !== null &&
    (targetQueue.status === status_antrean.DIPANGGIL ||
      targetQueue.status === status_antrean.SEDANG_DIPERIKSA);
  const canOpenForm = kewajiban.hasPendingAnnualScreening && isTargetQueueActive;

  return {
    hasPendingAnnualScreening: kewajiban.hasPendingAnnualScreening,
    canOpenForm,
    antreanId: isTargetQueueActive ? targetQueue.id : null,
    nomorAntrean: targetQueue?.nomor_antrean ?? null,
    receiptNumber: targetQueue ? formatQueueNumber("KLUSTER_3", targetQueue.nomor_antrean) : null,
    statusAntrean: targetQueue?.status ?? null,
    pendingForms: kewajiban.pendingForms,
    pendingForm: kewajiban.pendingForms[0] ?? null,
    nama: warga.nama,
    nik: warga.nik,
    sasaran: derived.sasaran_individu,
  };
}

/**
 * Memperbarui data hasil skrining Kluster 3 (aksi Edit) dengan validasi backend.
 *
 * Menerapkan:
 *   - Pembatasan periode laporan dan aturan immutability (§2.2).
 *   - Mempertahankan field identitas absolut dan locked (§2.3).
 *   - Evaluasi ulang kesimpulan rujukan & indikator TBC secara server-side.
 *   - Pencatatan log aktivitas audit.
 */
export async function updateHasilSkriningK3(
  hasilSkriningId: number,
  updatedFields: Record<string, unknown>,
  namaAktor: string,
  jabatanAktor: string = "Meja Kluster 3",
  options?: { pengeditKaderId?: number | null },
): Promise<{ success: boolean; kesimpulanRujukan: boolean; indikatorTbcPositif: boolean }> {
  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.hasil_skrining.findUniqueOrThrow({
      where: { id: hasilSkriningId },
      include: {
        master_warga: {
          select: {
            id: true,
            nama: true,
            tanggal_lahir: true,
            tanggal_meninggal: true,
            status_medis: true,
            jenis_kelamin: true,
          },
        },
        riwayat_pendaftaran: {
          select: {
            id: true,
            tanggal_pendaftaran: true,
            sasaran_saat_daftar: true,
            hasil_skrining: { select: { kategori_form_skrining: true } },
            antrean: { select: { kategori: true } },
          },
        },
      },
    });

    // Validasi Otoritas Meja Kluster 3 (_Global/04.md §11.3)
    if (!CANONICAL_K3_FORMS.includes(existing.kategori_form_skrining as (typeof CANONICAL_K3_FORMS)[number])) {
      throw new Error(
        `Kategori form "${existing.kategori_form_skrining}" tidak berada dalam kewenangan Meja Kluster 3.`
      );
    }

    if (
      jabatanAktor !== "Bidan" &&
      existing.kategori_form_skrining === "Form Kesehatan Jiwa" &&
      resolveHasilSkriningOriginCluster({
        kategori_form_skrining: existing.kategori_form_skrining,
        sesi_kehamilan_id: existing.sesi_kehamilan_id,
        riwayat_pendaftaran: existing.riwayat_pendaftaran,
      }) !== "KLUSTER_3"
    ) {
      throw new Error(
        "Record Form Kesehatan Jiwa ini berasal dari Meja Kluster 2 dan tidak dapat diubah oleh Meja Kluster 3.",
      );
    }

    // Pembatasan berdasarkan periode laporan dan aturan immutability (§2.2)
    const visitDate = existing.tanggal_kunjungan;
    const now = new Date();
    const { year: visitYear, month: visitMonth } = getCalendarDateInJakarta(visitDate);
    const { year: currentYear, month: currentMonth } = getCalendarDateInJakarta(now);
    const isPastPeriod = visitYear < currentYear || (visitYear === currentYear && visitMonth < currentMonth);

    if (isPastPeriod) {
      throw new Error(
        "Record hasil skrining pada periode laporan yang telah berlalu bersifat tetap (immutable) dan tidak dapat diubah."
      );
    }

    // Pastikan field identitas absolut dan locked tidak tertimpa nilai baru (§2.3, §8.2)
    const LOCKED_KEYS = [
      "usia",
      "usia_bulan",
      "nama",
      "nik",
      "no_kk",
      "tanggal_lahir",
      "jenis_kelamin",
      "rt_rw",
      "waktu_ke_posyandu",
    ];

    const safeUpdatedFields = sanitizeUpdatedFields(
      existing.kategori_form_skrining,
      updatedFields,
      LOCKED_KEYS,
    );

    const currentPayload = (existing.payload_jawaban ?? {}) as Record<string, unknown>;
    const mergedPayload: Record<string, unknown> = {
      ...currentPayload,
      ...safeUpdatedFields,
    };

    for (const key of LOCKED_KEYS) {
      if (currentPayload[key] !== undefined) {
        mergedPayload[key] = currentPayload[key];
      } else {
        delete mergedPayload[key];
      }
    }

    let kesimpulanRujukan = existing.kesimpulan_rujukan;
    let indikatorTbcPositif = existing.indikator_tbc_positif;

    if (existing.kategori_form_skrining === "Form Dewasa/Lansia") {
      const s3Rujukan = evaluasiIndikatorSection3DewasaLansia({
        tekanan_darah:
          typeof mergedPayload["tekanan_darah"] === "string"
            ? (mergedPayload["tekanan_darah"] as TekananDarahKlasifikasiK3Option)
            : null,
        gula_darah:
          typeof mergedPayload["gula_darah"] === "string"
            ? (mergedPayload["gula_darah"] as GulaDarahK3Option)
            : null,
      });
      const s5Rujukan = evaluasiIndikatorSection5DewasaLansia(
        typeof mergedPayload["skor_puma"] === "number" ? mergedPayload["skor_puma"] : null,
      );
      const s6TbcRujukan = evaluasiIndikatorSection6DewasaLansia({
        batuk_terus_menerus: mergedPayload["batuk_terus_menerus"] as string | null,
        demam_lebih_2_minggu: mergedPayload["demam_lebih_2_minggu"] as string | null,
        bb_tidak_naik_atau_turun_2_bulan: mergedPayload["bb_tidak_naik_atau_turun_2_bulan"] as string | null,
        kontak_erat_pasien_tbc: mergedPayload["kontak_erat_pasien_tbc"] as string | null,
      });
      kesimpulanRujukan = s3Rujukan || s5Rujukan || s6TbcRujukan;
      indikatorTbcPositif = s6TbcRujukan;
    } else if (existing.kategori_form_skrining === "Form SKILAS") {
      kesimpulanRujukan = evaluasiIndikatorSection2Skilas(mergedPayload);
    } else if (existing.kategori_form_skrining === "Form AKS") {
      kesimpulanRujukan = evaluasiIndikatorSection2Aks(mergedPayload);
    } else if (existing.kategori_form_skrining === "Form Kesehatan Jiwa") {
      const kjRes = evaluasiKesimpulanRujukanKesehatanJiwa(mergedPayload);
      kesimpulanRujukan = kjRes.kesimpulanRujukan;
    }

    await tx.hasil_skrining.update({
      where: { id: hasilSkriningId },
      data: {
        payload_jawaban: mergedPayload as Prisma.InputJsonValue,
        kesimpulan_rujukan: kesimpulanRujukan,
        indikator_tbc_positif: indikatorTbcPositif,
        pengedit_kader_id:
          jabatanAktor === "Bidan" ? null : (options?.pengeditKaderId ?? null),
        pengedit_nama_snapshot: namaAktor.trim().slice(0, 100),
        pengedit_modul: jabatanAktor.trim().slice(0, 50),
        diperbarui_pada: new Date(),
      },
    });

    return {
      success: true,
      kesimpulanRujukan,
      indikatorTbcPositif,
      kategoriForm: existing.kategori_form_skrining,
      wargaNama: existing.master_warga.nama,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  // Catat log aktivitas di luar transaksi agar tidak menghasilkan log hantu saat rollback
  await recordLogAktivitas({
    kategori_aktivitas: "Data Warga",
    jenis_ikon_status: "Info",
    nama_aktor_snapshot: namaAktor,
    jabatan_aktor_snapshot: jabatanAktor,
    deskripsi_aktivitas: `Pembaruan data hasil skrining (${result.kategoriForm}) warga ${result.wargaNama}`,
  });

  return {
    success: result.success,
    kesimpulanRujukan: result.kesimpulanRujukan,
    indikatorTbcPositif: result.indikatorTbcPositif,
  };
}

// ─── Submenu Kewajiban Tahunan (Daftar Unik per Warga, Read-Only) ────────────

export interface KewajibanTahunanItem {
  wargaId: number;
  riwayatPendaftaranId: number;
  hasilSkriningId: number;
  nama: string;
  nik: string;
  no_kk: string | null;
  jenis_kelamin: string;
  tanggal_lahir: string;
  rt_rw: string;
  sasaran_terkini: string;
  tanggal_kunjungan_terakhir: string;
  waktu_selesai_terakhir: string | null;
  kategori_form_terakhir: string;
  pendingForms: string[];
  pendingForm: string | null;
  activeQueue: {
    id: string;
    nomor_antrean: number;
    receiptNumber: string;
    status: string;
  } | null;
}

export interface KewajibanTahunanFilter {
  search?: string;
  sasaran?: string;
  rw?: string;
  rt?: string;
  form?: string; // khusus K3: "ALL" | "Form Kesehatan Jiwa" | "Form SKILAS" | "Form AKS" | "Kesehatan Jiwa" | "SKILAS" | "AKS"
  sort?: "A-Z" | "Z-A" | "baru-lama" | "lama-baru";
  limit?: number;
  page?: number;
}

export interface KewajibanTahunanResponse {
  items: KewajibanTahunanItem[];
  total: number;
  hasMore: boolean;
  tahunBerjalan: number;
}

function buildWargaSearchCondition(search?: string): Prisma.master_wargaWhereInput | null {
  if (!search || search.trim() === "") return null;
  const q = search.trim();
  const isPureDigits = /^\d+$/.test(q);
  if (isPureDigits) {
    return {
      OR: [
        { nik: { contains: q } },
        { no_kk: { contains: q } },
        { nama: { contains: q, mode: "insensitive" } },
      ],
    };
  }
  return {
    OR: [
      { nama: { startsWith: q, mode: "insensitive" } },
      { nik: { contains: q } },
      { no_kk: { contains: q } },
    ],
  };
}

function sortKewajibanTahunanItems(
  items: KewajibanTahunanItem[],
  sort?: KewajibanTahunanFilter["sort"],
  search?: string,
): KewajibanTahunanItem[] {
  const isNameSearch = Boolean(search && /[a-zA-Z]/.test(search.trim()));
  return [...items].sort((a, b) => {
    if (sort === "Z-A") {
      return b.nama.localeCompare(a.nama, "id", { sensitivity: "base" }) || b.wargaId - a.wargaId;
    }
    if (sort === "baru-lama" && !isNameSearch) {
      const dateCmp = b.tanggal_kunjungan_terakhir.localeCompare(a.tanggal_kunjungan_terakhir);
      return dateCmp !== 0 ? dateCmp : b.hasilSkriningId - a.hasilSkriningId;
    }
    if (sort === "lama-baru") {
      const dateCmp = a.tanggal_kunjungan_terakhir.localeCompare(b.tanggal_kunjungan_terakhir);
      return dateCmp !== 0 ? dateCmp : a.hasilSkriningId - b.hasilSkriningId;
    }
    // Default: A-Z
    return a.nama.localeCompare(b.nama, "id", { sensitivity: "base" }) || a.wargaId - b.wargaId;
  });
}

function normalizeK3PendingFormFilter(raw?: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.toUpperCase() === "ALL") return null;
  const lower = trimmed.toLowerCase();
  if (lower === "kesehatan jiwa" || lower === "form kesehatan jiwa") return "Form Kesehatan Jiwa";
  if (lower === "skilas" || lower === "form skilas") return "Form SKILAS";
  if (lower === "aks" || lower === "form aks") return "Form AKS";
  return trimmed;
}

/**
 * Mengambil daftar unik per warga (`master_warga.id`) yang pernah tercatat di Meja Kluster 2
 * dan masih memiliki kewajiban Form Kesehatan Jiwa belum tuntas pada tahun kalender berjalan (WIB).
 */
export async function getDaftarKewajibanTahunanK2(
  filter: KewajibanTahunanFilter = {},
): Promise<KewajibanTahunanResponse> {
  const operationalDate = getOperationalDate();
  const currentYear = getCalendarDateInJakarta(operationalDate).year;
  const awalTahun = new Date(Date.UTC(currentYear, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(currentYear + 1, 0, 1));
  const limit = Math.max(1, Math.min(filter.limit ?? 16, 100));
  const page = Math.max(1, filter.page ?? 1);
  const skip = (page - 1) * limit;

  const andConditions: Prisma.master_wargaWhereInput[] = [
    { status_keaktifan_warga: "AKTIF" },
    { jenis_kelamin: "PEREMPUAN" },
    { status_medis: { in: ["IBU_HAMIL", "IBU_NIFAS", "IBU_MENYUSUI"] } },
    {
      hasil_skrining: {
        some: {
          kategori_form_skrining: { in: [...K2_PRIMARY_FORMS] },
        },
      },
    },
    {
      NOT: {
        hasil_skrining: {
          some: {
            kategori_form_skrining: "Form Kesehatan Jiwa",
            tanggal_kunjungan: {
              gte: awalTahun,
              lt: awalTahunBerikutnya,
            },
          },
        },
      },
    },
  ];

  const searchCond = buildWargaSearchCondition(filter.search);
  if (searchCond) andConditions.push(searchCond);

  if (filter.rw?.trim() || filter.rt?.trim()) {
    const { buildExactRtRwFieldFilter } = await import("@/server/wilayah");
    const wargaRtRw = buildExactRtRwFieldFilter("rt_rw", filter.rw, filter.rt);
    if (wargaRtRw) {
      andConditions.push(wargaRtRw as Prisma.master_wargaWhereInput);
    }
  }

  const [aturanAktif, candidates] = await Promise.all([
    getAturanStatusUsiaAktif(),
    prisma.master_warga.findMany({
      where: { AND: andConditions },
      select: {
        id: true,
        nama: true,
        nik: true,
        no_kk: true,
        jenis_kelamin: true,
        tanggal_lahir: true,
        tanggal_meninggal: true,
        status_medis: true,
        status_keaktifan_warga: true,
        rt_rw: true,
        hasil_skrining: {
          where: {
            kategori_form_skrining: { in: [...K2_PRIMARY_FORMS] },
          },
          orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
          take: 1,
          select: {
            id: true,
            riwayat_pendaftaran_id: true,
            kategori_form_skrining: true,
            tanggal_kunjungan: true,
            riwayat_pendaftaran: {
              select: {
                waktu_selesai: true,
              },
            },
          },
        },
      },
    }),
  ]);

  const sasaranFilter = filter.sasaran?.trim();
  const filtered: KewajibanTahunanItem[] = [];

  for (const w of candidates) {
    const latest = w.hasil_skrining[0];
    if (!latest) continue;

    const { eligible, derived, jenisKelamin } = isWargaEligibleK2Annual(
      {
        status_keaktifan_warga: w.status_keaktifan_warga as string,
        jenis_kelamin: w.jenis_kelamin as string,
        status_medis: w.status_medis as string | null,
        tanggal_lahir: w.tanggal_lahir,
        tanggal_meninggal: w.tanggal_meninggal,
      },
      aturanAktif,
    );
    if (!eligible) continue;

    if (sasaranFilter && sasaranFilter !== "ALL") {
      if (sasaranFilter === "Ibu Nifas/Menyusui") {
        if (derived.sasaran_individu !== "Ibu Nifas" && derived.sasaran_individu !== "Ibu Menyusui") {
          continue;
        }
      } else if (derived.sasaran_individu.toLowerCase() !== sasaranFilter.toLowerCase()) {
        continue;
      }
    }

    filtered.push({
      wargaId: w.id,
      riwayatPendaftaranId: latest.riwayat_pendaftaran_id,
      hasilSkriningId: latest.id,
      nama: w.nama,
      nik: w.nik,
      no_kk: w.no_kk,
      jenis_kelamin: jenisKelamin,
      tanggal_lahir: w.tanggal_lahir.toISOString().slice(0, 10),
      rt_rw: w.rt_rw,
      sasaran_terkini: derived.sasaran_individu,
      tanggal_kunjungan_terakhir: latest.tanggal_kunjungan.toISOString().slice(0, 10),
      waktu_selesai_terakhir: latest.riwayat_pendaftaran.waktu_selesai
        ? latest.riwayat_pendaftaran.waktu_selesai.toISOString()
        : null,
      kategori_form_terakhir: latest.kategori_form_skrining,
      pendingForms: ["Form Kesehatan Jiwa"],
      pendingForm: "Form Kesehatan Jiwa",
      activeQueue: null,
    });
  }

  const sorted = sortKewajibanTahunanItems(filtered, filter.sort, filter.search);
  const total = sorted.length;
  const pageItems = sorted.slice(skip, skip + limit);

  if (pageItems.length > 0) {
    const pageWargaIds = pageItems.map((item) => item.wargaId);
    const activeQueues = await prisma.antrean.findMany({
      where: {
        kategori: "KLUSTER_2",
        tanggal_operasional: operationalDate,
        status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
        riwayat_pendaftaran: { warga_id: { in: pageWargaIds } },
      },
      select: {
        id: true,
        nomor_antrean: true,
        status: true,
        riwayat_pendaftaran: {
          select: { warga_id: true },
        },
      },
    });
    const queueMap = new Map<number, (typeof activeQueues)[0]>();
    for (const q of activeQueues) {
      if (q.riwayat_pendaftaran?.warga_id) {
        queueMap.set(q.riwayat_pendaftaran.warga_id, q);
      }
    }
    for (const item of pageItems) {
      const q = queueMap.get(item.wargaId);
      if (q) {
        item.activeQueue = {
          id: q.id,
          nomor_antrean: q.nomor_antrean,
          receiptNumber: formatQueueNumber("KLUSTER_2", q.nomor_antrean),
          status: q.status,
        };
      }
    }
  }

  return {
    items: pageItems,
    total,
    hasMore: skip + pageItems.length < total,
    tahunBerjalan: currentYear,
  };
}

/**
 * Mengambil daftar unik per warga (`master_warga.id`) yang pernah tercatat di Meja Kluster 3
 * dan masih memiliki kewajiban form tahunan belum tuntas (Kesehatan Jiwa / SKILAS / AKS)
 * pada tahun kalender berjalan (WIB).
 */
export async function getDaftarKewajibanTahunanK3(
  filter: KewajibanTahunanFilter = {},
): Promise<KewajibanTahunanResponse> {
  const operationalDate = getOperationalDate();
  const currentYear = getCalendarDateInJakarta(operationalDate).year;
  const awalTahun = new Date(Date.UTC(currentYear, 0, 1));
  const awalTahunBerikutnya = new Date(Date.UTC(currentYear + 1, 0, 1));
  const limit = Math.max(1, Math.min(filter.limit ?? 16, 100));
  const page = Math.max(1, filter.page ?? 1);
  const skip = (page - 1) * limit;

  const k3RecordedFormFilter: Prisma.hasil_skriningWhereInput = {
    OR: [
      { kategori_form_skrining: "Form Dewasa/Lansia" },
      { kategori_form_skrining: "Form SKILAS" },
      { kategori_form_skrining: "Form AKS" },
      {
        kategori_form_skrining: "Form Kesehatan Jiwa",
        riwayat_pendaftaran: {
          hasil_skrining: {
            none: {
              kategori_form_skrining: { in: [...K2_PRIMARY_FORMS] },
            },
          },
        },
      },
    ],
  };

  const andConditions: Prisma.master_wargaWhereInput[] = [
    { status_keaktifan_warga: "AKTIF" },
    {
      hasil_skrining: {
        some: k3RecordedFormFilter,
      },
    },
  ];

  const searchCond = buildWargaSearchCondition(filter.search);
  if (searchCond) andConditions.push(searchCond);

  if (filter.rw?.trim() || filter.rt?.trim()) {
    const { buildExactRtRwFieldFilter } = await import("@/server/wilayah");
    const wargaRtRw = buildExactRtRwFieldFilter("rt_rw", filter.rw, filter.rt);
    if (wargaRtRw) {
      andConditions.push(wargaRtRw as Prisma.master_wargaWhereInput);
    }
  }

  const [aturanAktif, candidates] = await Promise.all([
    getAturanStatusUsiaAktif(),
    prisma.master_warga.findMany({
      where: { AND: andConditions },
      select: {
        id: true,
        nama: true,
        nik: true,
        no_kk: true,
        jenis_kelamin: true,
        tanggal_lahir: true,
        tanggal_meninggal: true,
        status_medis: true,
        status_keaktifan_warga: true,
        rt_rw: true,
        hasil_skrining: {
          where: k3RecordedFormFilter,
          orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
          take: 1,
          select: {
            id: true,
            riwayat_pendaftaran_id: true,
            kategori_form_skrining: true,
            tanggal_kunjungan: true,
            riwayat_pendaftaran: {
              select: {
                waktu_selesai: true,
              },
            },
          },
        },
      },
    }),
  ]);

  if (candidates.length === 0) {
    return { items: [], total: 0, hasMore: false, tahunBerjalan: currentYear };
  }

  const candidateIds = candidates.map((w) => w.id);
  const completedRecords = await prisma.hasil_skrining.findMany({
    where: {
      warga_id: { in: candidateIds },
      kategori_form_skrining: { in: ["Form Kesehatan Jiwa", "Form SKILAS", "Form AKS"] },
      tanggal_kunjungan: {
        gte: awalTahun,
        lt: awalTahunBerikutnya,
      },
    },
    select: {
      warga_id: true,
      kategori_form_skrining: true,
    },
  });

  const completedMap = new Map<number, Set<string>>();
  for (const r of completedRecords) {
    if (!completedMap.has(r.warga_id)) {
      completedMap.set(r.warga_id, new Set<string>());
    }
    completedMap.get(r.warga_id)!.add(r.kategori_form_skrining);
  }

  const sasaranFilter = filter.sasaran?.trim();
  const normalizedFormFilter = normalizeK3PendingFormFilter(filter.form);
  const filtered: KewajibanTahunanItem[] = [];

  for (const w of candidates) {
    const latest = w.hasil_skrining[0];
    if (!latest) continue;

    const { forms: requiredForms, derived, jenisKelamin } = getK3RequiredAnnualForms(
      {
        status_keaktifan_warga: w.status_keaktifan_warga as string,
        jenis_kelamin: w.jenis_kelamin as string,
        status_medis: w.status_medis as string | null,
        tanggal_lahir: w.tanggal_lahir,
        tanggal_meninggal: w.tanggal_meninggal,
      },
      aturanAktif,
    );
    if (requiredForms.length === 0) continue;

    if (sasaranFilter && sasaranFilter !== "ALL") {
      if (derived.sasaran_individu.toLowerCase() !== sasaranFilter.toLowerCase()) {
        continue;
      }
    }

    const completedSet = completedMap.get(w.id) ?? new Set<string>();
    const pendingForms = requiredForms.filter((f) => !completedSet.has(f));
    if (pendingForms.length === 0) continue;

    if (normalizedFormFilter && !pendingForms.includes(normalizedFormFilter)) {
      continue;
    }

    filtered.push({
      wargaId: w.id,
      riwayatPendaftaranId: latest.riwayat_pendaftaran_id,
      hasilSkriningId: latest.id,
      nama: w.nama,
      nik: w.nik,
      no_kk: w.no_kk,
      jenis_kelamin: jenisKelamin,
      tanggal_lahir: w.tanggal_lahir.toISOString().slice(0, 10),
      rt_rw: w.rt_rw,
      sasaran_terkini: derived.sasaran_individu,
      tanggal_kunjungan_terakhir: latest.tanggal_kunjungan.toISOString().slice(0, 10),
      waktu_selesai_terakhir: latest.riwayat_pendaftaran.waktu_selesai
        ? latest.riwayat_pendaftaran.waktu_selesai.toISOString()
        : null,
      kategori_form_terakhir: latest.kategori_form_skrining,
      pendingForms,
      pendingForm: pendingForms[0] ?? null,
      activeQueue: null,
    });
  }

  const sorted = sortKewajibanTahunanItems(filtered, filter.sort, filter.search);
  const total = sorted.length;
  const pageItems = sorted.slice(skip, skip + limit);

  if (pageItems.length > 0) {
    const pageWargaIds = pageItems.map((item) => item.wargaId);
    const activeQueues = await prisma.antrean.findMany({
      where: {
        kategori: "KLUSTER_3",
        tanggal_operasional: operationalDate,
        status: { in: [status_antrean.DIPANGGIL, status_antrean.SEDANG_DIPERIKSA] },
        riwayat_pendaftaran: { warga_id: { in: pageWargaIds } },
      },
      select: {
        id: true,
        nomor_antrean: true,
        status: true,
        riwayat_pendaftaran: {
          select: { warga_id: true },
        },
      },
    });
    const queueMap = new Map<number, (typeof activeQueues)[0]>();
    for (const q of activeQueues) {
      if (q.riwayat_pendaftaran?.warga_id) {
        queueMap.set(q.riwayat_pendaftaran.warga_id, q);
      }
    }
    for (const item of pageItems) {
      const q = queueMap.get(item.wargaId);
      if (q) {
        item.activeQueue = {
          id: q.id,
          nomor_antrean: q.nomor_antrean,
          receiptNumber: formatQueueNumber("KLUSTER_3", q.nomor_antrean),
          status: q.status,
        };
      }
    }
  }

  return {
    items: pageItems,
    total,
    hasMore: skip + pageItems.length < total,
    tahunBerjalan: currentYear,
  };
}


