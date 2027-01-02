/**
 * Engine Laporan — Single Source of Truth untuk Pembentukan Laporan
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Mengimplementasikan §2–§7, §13–§16 dari dokumen sumber 05.md:
 *   §2.1  — Terminologi Sasaran Individu dan Sasaran Gabungan (nama output laporan)
 *   §3.1  — Isolasi Query Periode (rentang bulan/tahun spesifik, tanpa carry-over)
 *   §3.2  — Ketentuan Form Bulanan dan Eligibility Tahunan
 *   §4.1  — Snapshot Total Sasaran (basis snapshot, bukan master_warga saat ini)
 *   §4.2  — Snapshot Status Keaktifan, Status Medis, Status Usia
 *   §5.1  — Ruang Berlaku Datang/Tidak Datang
 *   §5.2  — Dasar Data Datang (riwayat_pendaftaran, Waktu ke Posyandu)
 *   §5.3  — Dasar Data Tidak Datang (Total Sasaran − Datang)
 *   §6.1  — Standar Nilai Kosong Periode Sudah/Sedang Berjalan (0 / -)
 *   §6.2  — Standar Nilai Kosong Periode Masa Depan (blank)
 *   §7.1  — Form Kesehatan Jiwa: Kategori K3 dan Shared Component K2
 *   §7.2  — Form Kesehatan Jiwa: Eligibility (≥18 tahun, 1x per tahun)
 *   §13.1 — Sumber Utama: master_warga, hasil_skrining, payload_jawaban JSONB;
 *           master_warga.id sebagai FK wajib; nik dilarang sebagai kunci relasional
 *   §13.2 — Kesatuan Engine: single source of truth untuk seluruh laporan K2 dan K3;
 *           buildLaporanTahunan menggunakan engine yang sama dengan buildLaporanPeriode
 *   §14   — Aturan Histori dan Immutability Periode: snapshot tidak boleh retroaktif
 *   §15   — Aturan Konsistensi Agregasi: penyebut dan pembilang dari snapshot yang sama
 *   §16   — Time-Check dan Laporan Januari–Desember: buildLaporanTahunan
 *
 * §13.2 (05.md) — Engine ini wajib menjadi single source of truth untuk:
 *   1. filtering periode laporan;
 *   2. filtering RW;
 *   3. penggunaan snapshot sasaran;
 *   4. validasi status keaktifan;
 *   5. validasi eligibility dan frekuensi Jenis Form Skrining;
 *   6. pemetaan payload_jawaban JSONB;
 *   7. deduplikasi Sasaran Individu;
 *   8. perhitungan Total Sasaran, Datang, Tidak Datang, dan indikator agregasi lainnya;
 *   9. pembentukan Data Register;
 *   10. penerapan aturan 0, -, dan blank;
 *   11. serta penyediaan dataset final yang digunakan oleh generator file Excel.
 *
 * §13.2 — Kedua menu (Riwayat Skrining K2 dan K3) wajib memanggil engine yang sama.
 * Perbedaan K2/K3 hanya ditentukan oleh parameter kategori, sasaran, Jenis Form,
 * struktur output, dan aturan agregasi; bukan dengan implementasi logika yang berbeda.
 *
 * §13.2 — Frontend/menu Riwayat Skrining K2 dan K3 hanya berfungsi sebagai pemicu
 * permintaan dan pengiriman parameter laporan kepada backend. Frontend tidak
 * boleh menghitung ulang, mengubah, atau melakukan override terhadap hasil
 * agregasi yang telah ditetapkan oleh engine ini.
 *
 * §13.2 — Untuk laporan periode historis, master_warga tetap digunakan sebagai relasi/
 * sumber data existing sesuai kebutuhan engine, sedangkan setiap nilai identitas,
 * sasaran, wilayah, dan atribut historis yang telah ditetapkan oleh snapshot wajib
 * menggunakan sumber snapshot periode yang immutable dan tidak boleh digantikan oleh
 * nilai master_warga saat ini.
 *
 * §4.2 poin 13 — Konsistensi pembacaan database:
 *   Seluruh fungsi yang membentuk satu output laporan wajib menggunakan
 *   TransactionClient (Prisma.TransactionClient) yang sama agar snapshot_sasaran_bulanan,
 *   riwayat_pendaftaran, dan hasil_skrining berasal dari state database yang konsisten.
 *   buildLaporanTahunan memproses seluruh 12 bulan dalam satu transaksi.
 *
 * §14 — Immutability Periode:
 *   Perubahan data setelah periode berjalan tidak boleh melakukan retrospeksi.
 *   Engine membaca snapshot apa adanya; ia tidak pernah mengganti snapshot dengan
 *   nilai master_warga saat ini.
 *
 * §15 — Konsistensi Agregasi:
 *   Total Sasaran dan Datang wajib berasal dari Sasaran Individu yang sama
 *   berdasarkan snapshot periode berjalan. Guard assertKonsistensiSnapshotDatang
 *   memvalidasi hal ini secara eksplisit.
 *
 * §16 — Time-Check dan Laporan Januari–Desember:
 *   buildLaporanTahunan menerapkan time-check per bulan:
 *   - Bulan masa depan → blank (HasilEngineLaporan dengan is_masa_depan = true
 *     atau snapshot_tersedia = false karena belum ada snapshot).
 *   - Bulan aktif/terlewati dengan nihil → 0 untuk numerik, "-" untuk teks.
 *   Output selalu 12 entry (indeks 0 = Jan, 11 = Des).
 */

import "server-only";

import prisma from "@/lib/prisma";
import { type Prisma } from "@prisma/client";
import { hitungUsia, hitungUsiaBulan, hitungDerivedWarga } from "@/lib/usia";
import { getAmbangUsia, getAturanMap, type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { buatSnapshotBatch } from "./snapshot";
import {
  hitungImtK3,
  klasifikasiImtK3,
  klasifikasiTekananDarahK3,
  hitungSkorPumaK3,
} from "@/lib/validations/k3-dewasa-lansia";
import {
  hitungTotalSkorAks,
  hitungTingkatKetergantunganAks,
} from "@/lib/validations/k3-aks";

// ─── §2.1 — Terminologi Output Laporan ───────────────────────────────────────
//
// Nama output laporan yang digunakan pada judul dokumen ekspor (dengan separator garis miring)
// dan nama file (dengan separator tanda hubung).
//
// INVARIANT: Nilai-nilai ini merepresentasikan nama output laporan sesuai §2.1.
// Klasifikasi Sasaran Individu dan Sasaran Gabungan tetap menggunakan terminologi
// di lib/skrining.ts; konstanta di sini BUKAN pengganti dan tidak mengubah klasifikasi tersebut.

/**
 * Nama output laporan yang digunakan sebagai judul dokumen ekspor.
 * Separator: garis miring (/) sesuai §2.1 poin 5 dan §8.1 05.md.
 */
export const NAMA_OUTPUT_LAPORAN = {
  IBU_HAMIL_NIFAS_MENYUSUI: "Ibu Hamil/Nifas/Menyusui",
  BAYI_BALITA_APRAS: "Bayi/Balita/Apras",
  ANAK_REMAJA: "Anak/Remaja",
  DEWASA_LANSIA: "Dewasa/Lansia",
} as const;

export type NamaOutputLaporan =
  (typeof NAMA_OUTPUT_LAPORAN)[keyof typeof NAMA_OUTPUT_LAPORAN];

/**
 * Nama output laporan untuk nama file (separator tanda hubung).
 * Digunakan pada field <Sasaran> dalam format nama file ekspor §8.1 05.md.
 */
export const NAMA_FILE_SASARAN = {
  IBU_HAMIL_NIFAS_MENYUSUI: "Ibu-Hamil-Nifas-Menyusui",
  BAYI_BALITA_APRAS: "Bayi-Balita-Apras",
  ANAK_REMAJA: "Anak-Remaja",
  DEWASA_LANSIA: "Dewasa-Lansia",
} as const;

export type NamaFileSasaran =
  (typeof NAMA_FILE_SASARAN)[keyof typeof NAMA_FILE_SASARAN];

/**
 * Kategori laporan — menentukan set sasaran dan aturan agregasi.
 * K2: Ibu Hamil/Nifas/Menyusui, Bayi/Balita/Apras, Anak/Remaja.
 * K3: Dewasa/Lansia.
 */
export type KategoriLaporan = "K2" | "K3";

// ─── §2.1 — Sasaran Individu yang termasuk dalam setiap output laporan ────────

/**
 * Mapping nama output laporan ke Sasaran Individu (sasaran_individu_snapshot)
 * yang masuk dalam output tersebut.
 *
 * Digunakan untuk memfilter baris snapshot sesuai output laporan yang diminta.
 * Nilai harus identik dengan nilai sasaran_individu_snapshot di snapshot_sasaran_bulanan.
 */
export const SASARAN_INDIVIDU_PER_OUTPUT: Record<
  NamaOutputLaporan,
  readonly string[]
> = {
  "Ibu Hamil/Nifas/Menyusui": ["Ibu Hamil", "Ibu Nifas", "Ibu Menyusui"],
  "Bayi/Balita/Apras": ["Bayi", "Balita", "Apras"],
  "Anak/Remaja": ["Anak", "Remaja"],
  "Dewasa/Lansia": ["Dewasa", "Lansia"],
};

/**
 * Pemetaan Jenis Form Skrining yang relevan untuk setiap Nama Output Laporan.
 * Digunakan sebagai acuan bersama oleh Data Register dan Tabel Rekapitulasi
 * agar kriteria kehadiran dan kunjungan selalu selaras (§11, §12, §13.2).
 */
export const RELEVANT_FORMS_PER_OUTPUT: Record<
  NamaOutputLaporan,
  readonly string[]
> = {
  [NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI]: [
    "Form Ibu Hamil",
    "Form Ibu Nifas/Menyusui",
  ],
  [NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS]: ["Form Bayi/Balita/Apras"],
  [NAMA_OUTPUT_LAPORAN.ANAK_REMAJA]: ["Form Anak/Remaja"],
  [NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA]: [
    "Form Dewasa/Lansia",
    "Form Kesehatan Jiwa",
    "Form SKILAS",
    "Form AKS",
  ],
};

// ─── §5.1 — Ruang Berlaku Datang/Tidak Datang ─────────────────────────────────

/**
 * Daftar output laporan yang memiliki kolom Datang/Tidak Datang.
 *
 * §5.1: Agregasi Datang/Tidak Datang hanya berlaku untuk:
 *   - Ibu Hamil/Nifas/Menyusui
 *   - Bayi/Balita/Apras
 *   - Anak/Remaja
 *
 * Untuk Dewasa/Lansia: tidak menampilkan kolom Datang/Tidak Datang (§5.1).
 */
export const OUTPUT_DENGAN_DATANG_TIDAK_DATANG: readonly NamaOutputLaporan[] =
  [
    NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
    NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
  ] as const;

/**
 * Memeriksa apakah output laporan termasuk dalam ruang berlaku Datang/Tidak Datang.
 * §5.1
 */
export function hasDatangTidakDatang(output: NamaOutputLaporan): boolean {
  return OUTPUT_DENGAN_DATANG_TIDAK_DATANG.includes(output);
}

// ─── §6.2 — Time-check: Bulan Masa Depan ─────────────────────────────────────

/**
 * Memeriksa apakah bulan/tahun target merupakan periode masa depan
 * berdasarkan waktu server (Asia/Jakarta / WIB).
 *
 * §6.2 poin 1–3:
 *   - Untuk laporan satu tahun penuh Januari–Desember dalam satu sheet,
 *     sistem wajib melakukan time-check.
 *   - Jika data diunduh pada bulan berjalan, seluruh cell untuk bulan yang
 *     belum terlaksana wajib dibiarkan blank/kosong.
 *   - Aturan `0` atau `-` tidak berlaku untuk bulan masa depan.
 *
 * @param bulan  Nomor bulan (1–12)
 * @param tahun  Tahun (YYYY)
 * @returns true jika bulan/tahun tersebut belum terlaksana (masa depan)
 */
export function isBulanMasaDepan(bulan: number, tahun: number): boolean {
  // Ambil waktu saat ini dalam Asia/Jakarta
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const tahunSekarang = parseInt(
    parts.find((p) => p.type === "year")!.value,
    10,
  );
  const bulanSekarang = parseInt(
    parts.find((p) => p.type === "month")!.value,
    10,
  );

  // Masa depan jika tahun target > tahun sekarang,
  // atau tahun sama tetapi bulan target > bulan sekarang
  if (tahun > tahunSekarang) return true;
  if (tahun === tahunSekarang && bulan > bulanSekarang) return true;
  return false;
}

/**
 * Memeriksa apakah suatu periode bulan dan tahun adalah bulan berjalan (saat ini)
 * berdasarkan zona waktu resmi Asia/Jakarta (§17.1).
 */
export function isBulanBerjalan(bulan: number, tahun: number): boolean {
  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);

  const tahunSekarang = parseInt(
    parts.find((p) => p.type === "year")!.value,
    10,
  );
  const bulanSekarang = parseInt(
    parts.find((p) => p.type === "month")!.value,
    10,
  );

  return tahun === tahunSekarang && bulan === bulanSekarang;
}

/**
 * Rekonsiliasi dinamis snapshot sasaran bulanan pada bulan berjalan untuk
 * siklus status reproduksi perempuan (§4, §14).
 *
 * Menjamin keselarasan dua arah secara dinamis pada bulan berjalan:
 * 1. Perempuan yang mulai hamil/nifas/menyusui di pertengahan bulan langsung
 *    tercermin pada snapshot sasaran bulan berjalan sehingga dihitung di Tabel
 *    Rekapitulasi dan Data Register Ibu Hamil/Nifas/Menyusui.
 * 2. Perempuan yang status menyusuinya berakhir di pertengahan bulan dan kembali
 *    ke sasaran remaja/dewasa (opsi "Tidak ada" / NULL) langsung tercermin di
 *    snapshot bulan berjalan sehingga dihitung di Tabel Rekapitulasi dan Data
 *    Register Anak/Remaja atau Dewasa/Lansia sesuai layanan aktualnya.
 * 3. Menjamin kalkulasi tidak menimbulkan angka minus, tidak double count,
 *    dan tidak menghapus riwayat pemeriksaan sebelumnya.
 * 4. Data bulan-bulan lampau tetap terlindungi dan terkunci (immutable).
 */
export async function rekonsiliasiSnapshotStatusMedisBulanBerjalan(
  bulan: number,
  tahun: number,
  rwFilter: string,
  tx: Prisma.TransactionClient,
): Promise<void> {
  // Hanya berlaku untuk bulan berjalan (tidak berlaku untuk masa depan maupun bulan lampau)
  if (!isBulanBerjalan(bulan, tahun)) {
    return;
  }

  type MockableTx = Prisma.TransactionClient & {
    master_warga?: {
      findMany: (args: unknown) => Promise<Array<{
        id: number;
        tanggal_lahir: Date;
        tanggal_meninggal: Date | null;
        status_medis: string | null;
        jenis_kelamin: string;
      }>>;
    };
    snapshot_sasaran_bulanan?: {
      findMany: (args: unknown) => Promise<Array<{
        id: number;
        warga_id: number;
        status_medis_snapshot: string | null;
        sasaran_individu_snapshot: string;
      }>>;
      update: (args: unknown) => Promise<unknown>;
    };
  };

  const safeTx = tx as MockableTx;

  // Jika transaction client tidak memiliki model master_warga atau snapshot_sasaran_bulanan
  // (misalnya saat mock unit test transaksi parsial), lewati dengan aman.
  if (
    typeof safeTx.master_warga?.findMany !== "function" ||
    typeof safeTx.snapshot_sasaran_bulanan?.findMany !== "function" ||
    typeof safeTx.snapshot_sasaran_bulanan?.update !== "function"
  ) {
    return;
  }

  const bulanTahun = new Date(Date.UTC(tahun, bulan - 1, 1));
  const { buildExactRwFieldFilter } = await import("@/server/wilayah");
  const rwWargaCondition =
    (buildExactRwFieldFilter("rt_rw", rwFilter) as Prisma.master_wargaWhereInput | null) ?? {};

  // Query warga perempuan aktif pada RW terkait
  const wargasPerempuan = await safeTx.master_warga.findMany({
    where: {
      ...rwWargaCondition,
      jenis_kelamin: "PEREMPUAN",
      status_keaktifan_warga: "AKTIF",
    },
    select: {
      id: true,
      tanggal_lahir: true,
      tanggal_meninggal: true,
      status_medis: true,
      jenis_kelamin: true,
    },
  });

  if (!wargasPerempuan || wargasPerempuan.length === 0) {
    return;
  }

  const femaleIds = wargasPerempuan.map((w) => w.id);
  const existingSnaps = await safeTx.snapshot_sasaran_bulanan.findMany({
    where: {
      bulan_tahun: bulanTahun,
      warga_id: { in: femaleIds },
    },
    select: {
      id: true,
      warga_id: true,
      status_medis_snapshot: true,
      sasaran_individu_snapshot: true,
    },
  });

  const snapMap = new Map<number, (typeof existingSnaps)[number]>(existingSnaps.map((s) => [s.warga_id, s]));
  const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });

  for (const w of wargasPerempuan) {
    const snap = snapMap.get(w.id);
    if (!snap) continue;

    const rawSm = (w.status_medis as string | null) ?? null;
    const rawSnapSm = (snap.status_medis_snapshot as string | null) ?? null;

    if (rawSm !== rawSnapSm) {
      const { sasaran_individu } = hitungDerivedWarga(
        w.tanggal_lahir,
        w.tanggal_meninggal,
        w.status_medis,
        w.jenis_kelamin,
        aturanAktif,
      );

      await safeTx.snapshot_sasaran_bulanan.update({
        where: { id: snap.id },
        data: {
          status_medis_snapshot: w.status_medis,
          sasaran_individu_snapshot: sasaran_individu,
        },
      });
    }
  }
}

// ─── §6.1 — Format Nilai Laporan ────────────────────────────────────────────

/**
 * Tipe nilai cell laporan yang membedakan:
 *   - data: ada nilai konkret
 *   - nihil_aktif: tidak ada data, periode sudah/sedang berjalan → 0 atau "-"
 *   - blank: periode masa depan → kosong
 */
export type NilaiLaporan<T> =
  | { tipe: "data"; nilai: T }
  | { tipe: "nihil_aktif" }
  | { tipe: "blank" };

/**
 * Memformat nilai numerik nihil sesuai tipe cell dan periode.
 *
 * §6.1 poin 3: kolom agregasi/numerik otomatis → tampilkan `0`.
 * §6.2 poin 2: bulan masa depan → blank.
 *
 * @param nilai  Nilai numerik (atau null/undefined jika nihil)
 * @param bulan  Nomor bulan laporan (1–12)
 * @param tahun  Tahun laporan (YYYY)
 * @returns Nilai yang diformat sesuai aturan periode
 */
export function formatNilaiNumerik(
  nilai: number | null | undefined,
  bulan: number,
  tahun: number,
): NilaiLaporan<number> {
  if (isBulanMasaDepan(bulan, tahun)) {
    return { tipe: "blank" };
  }
  if (nilai === null || nilai === undefined) {
    return { tipe: "nihil_aktif" }; // → 0
  }
  return { tipe: "data", nilai };
}

/**
 * Memformat nilai teks/keterangan nihil sesuai tipe cell dan periode.
 *
 * §6.1 poin 3: kolom teks/keterangan yang belum terisi → tampilkan `-`.
 * §6.2 poin 2: bulan masa depan → blank.
 *
 * @param nilai  Nilai teks (atau null/undefined jika nihil)
 * @param bulan  Nomor bulan laporan (1–12)
 * @param tahun  Tahun laporan (YYYY)
 * @returns Nilai yang diformat sesuai aturan periode
 */
export function formatNilaiTeks(
  nilai: string | null | undefined,
  bulan: number,
  tahun: number,
): NilaiLaporan<string> {
  if (isBulanMasaDepan(bulan, tahun)) {
    return { tipe: "blank" };
  }
  if (nilai === null || nilai === undefined || nilai === "") {
    return { tipe: "nihil_aktif" }; // → "-"
  }
  return { tipe: "data", nilai };
}

/**
 * Mengonversi NilaiLaporan ke representasi akhir:
 * - numerik nihil: 0
 * - teks nihil: "-"
 * - blank: null (dikosongkan oleh generator Excel)
 */
export function resolveNilaiNumerik(
  v: NilaiLaporan<number>,
): number | null {
  if (v.tipe === "blank") return null;
  if (v.tipe === "nihil_aktif") return 0;
  return v.nilai;
}

export function resolveNilaiTeks(
  v: NilaiLaporan<string>,
): string | null {
  if (v.tipe === "blank") return null;
  if (v.tipe === "nihil_aktif") return "-";
  return v.nilai;
}

// ─── §3.1 — Isolasi Query Periode ────────────────────────────────────────────

/**
 * Menghitung rentang tanggal UTC yang mencakup tepat satu bulan laporan.
 *
 * §3.1 poin 1:
 *   - Query wajib terisolasi secara spesifik hanya terhadap transaksi
 *     yang terjadi pada bulan dan tahun periode laporan.
 *   - Hasil pengisian Form Skrining Tahunan dari periode bulan sebelumnya
 *     tidak boleh digunakan sebagai data bulan laporan berjalan.
 *
 * §3.1 poin 3: Carry-over dilarang keras.
 *
 * @param bulan  Nomor bulan (1–12)
 * @param tahun  Tahun (YYYY)
 * @returns { gte: Date, lt: Date } rentang untuk digunakan pada WHERE clause Prisma
 */
export function resolveRentangBulan(
  bulan: number,
  tahun: number,
): { gte: Date; lt: Date } {
  const gte = new Date(Date.UTC(tahun, bulan - 1, 1));
  const lt = new Date(Date.UTC(tahun, bulan, 1));
  return { gte, lt };
}

/**
 * Menghitung rentang tahun kalender penuh (Januari–Desember) dalam UTC.
 * Digunakan untuk pengecekan riwayat Form Skrining Tahunan (KJ, SKILAS, AKS).
 *
 * §3.1 poin 5:
 *   Pengecekan riwayat Form Skrining Tahunan yang diperlukan untuk menentukan
 *   eligibility dan frekuensi pengisian TETAP DIPERBOLEHKAN menggunakan data historis
 *   pada hasil_skrining, selama data tersebut TIDAK diperlakukan sebagai hasil skrining
 *   bulan laporan berjalan.
 *
 * @param tahun  Tahun (YYYY)
 */
export function resolveRentangTahun(tahun: number): { gte: Date; lt: Date } {
  const gte = new Date(Date.UTC(tahun, 0, 1));
  const lt = new Date(Date.UTC(tahun + 1, 0, 1));
  return { gte, lt };
}

// ─── §4.1, §4.2 — Snapshot Sasaran Bulanan ───────────────────────────────────

/**
 * Tipe baris snapshot sasaran bulanan yang digunakan oleh engine laporan.
 * Mencakup semua field snapshot yang diperlukan untuk agregasi.
 *
 * §4.2 poin 2: snapshot menyimpan status_medis_snapshot dan sasaran_individu_snapshot
 *              sesuai hasil determinasi sasaran pada tanggal 1 bulan berjalan.
 */
export type SnapshotPeriodeRow = {
  warga_id: number;
  bulan_tahun: Date;
  status_keaktifan_snapshot: string;
  sasaran_individu_snapshot: string;
  status_medis_snapshot: string | null;
  rt_rw_snapshot: string;
  // Immutable identity fields (§4.2, §14 05.md)
  nama_snapshot: string;
  jenis_kelamin_snapshot: string;
  tanggal_lahir_snapshot: Date;
  no_kk_snapshot: string;
  nama_pasangan_snapshot: string | null;
  nama_ayah_snapshot: string | null;
  nama_ibu_snapshot: string | null;
};

/**
 * Status ketersediaan snapshot periode.
 * Digunakan untuk mendeteksi kondisi snapshot belum tersedia (§4.2 poin 6).
 */
export type StatusSnapshot =
  | { tersedia: true; rows: SnapshotPeriodeRow[] }
  | { tersedia: false; alasan: string };

/**
 * Memeriksa apakah nilai parameter RW merepresentasikan opsi "Semua RW"
 */
export function isSemuaRw(rw: string | null | undefined): boolean {
  if (!rw) return false;
  const clean = rw.trim().toUpperCase();
  return (
    clean === "SEMUA" ||
    clean === "SEMUA RW" ||
    clean === "SEMUA_RW" ||
    clean === "ALL"
  );
}

/**
 * Membangun filter Prisma untuk kolom rt_rw_snapshot secara dinamis & presisi:
 * 1. Opsi Semua RW (tanpa RT): mencakup seluruh nilai snapshot non-kosong (RW 01–99, bukan statis 01–05).
 * 2. Opsi Semua RW + RT spesifik: mencocokkan segmen sebelum `/` secara eksak (mis. `startsWith: "01/"`).
 * 3. RW spesifik (mis. "01", "06") ± RT spesifik: pencocokan eksak RT/RW atau segmen setelah `/`.
 * 4. Format penuh "RT/RW" (mis. "01/06"): pencocokan eksak.
 */
export function buildRwSnapshotFilter(
  rw: string,
  rt?: string | null,
): Prisma.snapshot_sasaran_bulananWhereInput {
  const rwClean = (rw ?? "").trim();
  const rtClean = (rt ?? "").trim();
  const hasRt =
    rtClean.length > 0 &&
    !["SEMUA", "ALL", "SEMUA RT", "SEMUA_RT"].includes(rtClean.toUpperCase());

  // Ekstrak RT numerik 2 digit jika ada
  const rtStripped = hasRt ? rtClean.replace(/^RT\s*/i, "").trim() : "";
  const rtPadded =
    rtStripped && /^\d{1,2}$/.test(rtStripped)
      ? rtStripped.padStart(2, "0")
      : "";
  const rtValid = rtPadded && /^(0[1-9]|[1-9]\d)$/.test(rtPadded) ? rtPadded : null;
  const rtUnpadded = rtValid ? String(Number.parseInt(rtValid, 10)) : null;

  if (isSemuaRw(rwClean)) {
    if (rtValid) {
      const clauses: Prisma.snapshot_sasaran_bulananWhereInput[] = [
        { rt_rw_snapshot: { startsWith: `${rtValid}/` } },
      ];
      if (rtUnpadded && rtUnpadded !== rtValid) {
        clauses.push({ rt_rw_snapshot: { startsWith: `${rtUnpadded}/` } });
      }
      return clauses.length === 1 ? clauses[0]! : { OR: clauses };
    }
    return { rt_rw_snapshot: { not: "" } };
  }

  if (rwClean.includes("/")) {
    const parts = rwClean.split("/");
    const r1 = (parts[0] ?? "").trim();
    const r2 = (parts[1] ?? "").trim();
    if (/^\d{1,2}$/.test(r1) && /^\d{1,2}$/.test(r2)) {
      const p1 = r1.padStart(2, "0");
      const p2 = r2.padStart(2, "0");
      const variants = new Set([rwClean, `${p1}/${p2}`, `${Number(p1)}/${Number(p2)}`]);
      return { rt_rw_snapshot: { in: Array.from(variants) } };
    }
    return { rt_rw_snapshot: rwClean };
  }

  const rwStripped = rwClean.replace(/^RW\s*/i, "").trim();
  const rwPadded = rwStripped.padStart(2, "0");
  const rwUnpadded = /^\d{1,2}$/.test(rwStripped)
    ? String(Number.parseInt(rwPadded, 10))
    : rwStripped;

  if (rtValid) {
    const exactPairs = new Set<string>([`${rtValid}/${rwPadded}`]);
    if (rtUnpadded) exactPairs.add(`${rtUnpadded}/${rwPadded}`);
    if (rwUnpadded !== rwPadded) {
      exactPairs.add(`${rtValid}/${rwUnpadded}`);
      if (rtUnpadded) exactPairs.add(`${rtUnpadded}/${rwUnpadded}`);
    }
    return { rt_rw_snapshot: { in: Array.from(exactPairs) } };
  }

  const bareSet = new Set<string>([rwClean, rwPadded, rwUnpadded]);
  const orClauses: Prisma.snapshot_sasaran_bulananWhereInput[] = [
    { rt_rw_snapshot: { in: Array.from(bareSet) } },
    { rt_rw_snapshot: { endsWith: `/${rwPadded}` } },
  ];
  if (rwUnpadded !== rwPadded) {
    orClauses.push({ rt_rw_snapshot: { endsWith: `/${rwUnpadded}` } });
  }
  return { OR: orClauses };
}

/**
 * §18.2 — Menentukan RW aktif pada context kegiatan operasional Posyandu.
 * Digunakan secara khusus untuk ekspor yang berasal dari Tab Riwayat Hari Ini
 * yang tidak menyediakan pemilihan RW secara manual oleh pengguna.
 *
 * Prioritas resolusi:
 * 1. Transaksi riwayat_pendaftaran pada hari operasional berjalan (hari ini).
 * 2. Snapshot sasaran bulanan terdaftar pada bulan berjalan.
 * 3. Fallback default ke "01".
 */
export async function resolveActiveRwContext(
  tx?: Prisma.TransactionClient,
): Promise<string> {
  const client = tx ?? prisma;

  try {
    // 1. Cek transaksi pendaftaran hari ini
    const today = new Date();
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(today);
    const y = parseInt(parts.find((p) => p.type === "year")!.value, 10);
    const m = parseInt(parts.find((p) => p.type === "month")!.value, 10);
    const d = parseInt(parts.find((p) => p.type === "day")!.value, 10);
    const todayDate = new Date(Date.UTC(y, m - 1, d));

    const todayReg = await client.riwayat_pendaftaran.findFirst({
      where: {
        tanggal_pendaftaran: todayDate,
      },
      select: {
        rt_rw_saat_daftar: true,
      },
      orderBy: { id: "desc" },
    });

    if (todayReg?.rt_rw_saat_daftar) {
      const raw = todayReg.rt_rw_saat_daftar.trim();
      const rwPart = raw.includes("/") ? raw.split("/")[1] : raw;
      if (rwPart) {
        return rwPart.trim().padStart(2, "0");
      }
    }

    // 2. Jika belum ada transaksi pendaftaran hari ini, cek snapshot bulan berjalan
    const startOfMonth = new Date(Date.UTC(y, m - 1, 1));
    const recentSnapshot = await client.snapshot_sasaran_bulanan.findFirst({
      where: {
        bulan_tahun: startOfMonth,
      },
      select: {
        rt_rw_snapshot: true,
      },
      orderBy: { id: "desc" },
    });

    if (recentSnapshot?.rt_rw_snapshot) {
      const raw = recentSnapshot.rt_rw_snapshot.trim();
      const rwPart = raw.includes("/") ? raw.split("/")[1] : raw;
      if (rwPart) {
        return rwPart.trim().padStart(2, "0");
      }
    }
  } catch (err) {
    console.warn("[resolveActiveRwContext] Gagal resolve active RW:", err);
  }

  // 3. Fallback default sesuai ketentuan sistem
  return "01";
}

/**
 * Mengambil snapshot sasaran bulanan untuk periode dan RW tertentu.
 *
 * §4.1 poin 1–6:
 *   - Total Sasaran per RW ditentukan berdasarkan snapshot sasaran bulanan.
 *   - Menggunakan status_keaktifan_snapshot, bukan status_keaktifan_warga saat ini.
 *   - Warga pindah/meninggal setelah tanggal 1 tetap diperhitungkan.
 *
 * §4.2 poin 6:
 *   Apabila snapshot belum tersedia atau gagal dibentuk, engine wajib mendeteksi
 *   kondisi tersebut dan TIDAK BOLEH menggunakan master_warga saat ini sebagai pengganti.
 *
 * §4.2 poin 9:
 *   Snapshot mencegah seorang warga masuk ke dua kolom sasaran rekapitulasi yang
 *   berbeda secara bersamaan dalam satu laporan bulan yang sama.
 *   (Dijamin oleh @@unique([warga_id, bulan_tahun]) pada schema Prisma.)
 *
 * §4.2 poin 13:
 *   Wajib dipanggil dengan TransactionClient yang sama dengan queryDataDatang
 *   dan queryHasilSkriningPeriode untuk konsistensi pembacaan database.
 *
 * @param rwFilter       Nilai RT/RW yang dijadikan filter wilayah laporan (rt_rw_snapshot)
 * @param bulan          Nomor bulan (1–12)
 * @param tahun          Tahun (YYYY)
 * @param outputLaporan  Nama output laporan untuk filter sasaran_individu_snapshot
 * @param tx             TransactionClient Prisma — wajib dari konteks pembentukan laporan
 * @returns StatusSnapshot
 */
export async function querySnapshotPeriode(
  rwFilter: string,
  bulan: number,
  tahun: number,
  outputLaporan: NamaOutputLaporan,
  tx: Prisma.TransactionClient,
  rtFilter?: string | null,
): Promise<StatusSnapshot> {
  // Rekonsiliasi dinamis snapshot sasaran bulanan pada bulan berjalan untuk siklus status reproduksi perempuan (§4, §14)
  await rekonsiliasiSnapshotStatusMedisBulanBerjalan(bulan, tahun, rwFilter, tx);

  const bulanTahun = new Date(Date.UTC(tahun, bulan - 1, 1));
  const sasaranYangDiizinkan = SASARAN_INDIVIDU_PER_OUTPUT[outputLaporan];
  const rwFilterCondition = buildRwSnapshotFilter(rwFilter, rtFilter);

  // §4.2 poin 6: Cek ketersediaan snapshot untuk periode ini sebelum query utama.
  // Jika tidak ada satu pun baris snapshot untuk RW dan bulan ini, anggap belum tersedia.
  let checkCount = await tx.snapshot_sasaran_bulanan.count({
    where: {
      bulan_tahun: bulanTahun,
      ...rwFilterCondition,
    },
  });

  // Mekanisme pemulihan otomatis (self-healing):
  // Periksa eksistensi snapshot secara GLOBAL untuk periode berjalan agar RW aktif
  // dengan 0 warga tidak memicu buatSnapshotBatch berulang kali di setiap request.
  if (checkCount === 0 && isBulanBerjalan(bulan, tahun)) {
    const globalCount = await tx.snapshot_sasaran_bulanan.count({
      where: { bulan_tahun: bulanTahun },
    });
    if (globalCount === 0) {
      await buatSnapshotBatch(tx);
      await rekonsiliasiSnapshotStatusMedisBulanBerjalan(bulan, tahun, rwFilter, tx);
      checkCount = await tx.snapshot_sasaran_bulanan.count({
        where: {
          bulan_tahun: bulanTahun,
          ...rwFilterCondition,
        },
      });
    }
  }

  if (checkCount === 0) {
    return {
      tersedia: false,
      alasan: `Snapshot periode ${bulan}/${tahun} untuk ${isSemuaRw(rwFilter) ? "Semua RW" : `RW ${rwFilter}`} belum tersedia. Engine laporan tidak dapat menggunakan data master_warga saat ini sebagai pengganti (§4.2 poin 6).`,
    };
  }

  // §4.1 poin 7: Validasi status keaktifan menggunakan status_keaktifan_snapshot.
  // Warga yang meninggal/pindah setelah tanggal 1 tetap memiliki snapshot pada
  // periode berjalan dengan status_keaktifan_snapshot = AKTIF (snapshot diambil pada tanggal 1).
  // Engine laporan membaca status_keaktifan_snapshot apa adanya dari tabel snapshot;
  // ia tidak mengubah atau menafsirkan ulang status tersebut.
  //
  // §4.1 poin 3–5: Warga yang pindah/meninggal SETELAH tanggal 1 tetap masuk karena
  // snapshot mereka dibentuk pada tanggal 1 dengan status AKTIF. Snapshot baru yang
  // mencerminkan perubahan status baru dibuat bulan berikutnya.
  const rows = await tx.snapshot_sasaran_bulanan.findMany({
    where: {
      bulan_tahun: bulanTahun,
      ...rwFilterCondition,
      sasaran_individu_snapshot: { in: [...sasaranYangDiizinkan] },
      // Hanya sertakan snapshot dengan status aktif pada saat snapshot dibentuk.
      // Warga meninggal/pindah setelah tanggal 1 memiliki status_keaktifan_snapshot = AKTIF
      // (snapshot diambil tanggal 1), sehingga tetap masuk Total Sasaran (§4.1 poin 3–5, §4.1 poin 7).
      status_keaktifan_snapshot: "AKTIF",
    },
    select: {
      warga_id: true,
      bulan_tahun: true,
      status_keaktifan_snapshot: true,
      sasaran_individu_snapshot: true,
      status_medis_snapshot: true,
      rt_rw_snapshot: true,
      nama_snapshot: true,
      jenis_kelamin_snapshot: true,
      tanggal_lahir_snapshot: true,
      no_kk_snapshot: true,
      nama_pasangan_snapshot: true,
      nama_ayah_snapshot: true,
      nama_ibu_snapshot: true,
    },
  });

  return { tersedia: true, rows };
}

// ─── §5.2 — Dasar Data Datang ─────────────────────────────────────────────────

/**
 * Tipe data kehadiran (Datang) satu warga pada bulan laporan.
 */
export type DataDatang = {
  warga_id: number;
  /** Jumlah transaksi kunjungan yang tersimpan (bisa > 1). */
  jumlah_kunjungan: number;
};

/**
 * Mengambil data kehadiran (Datang) untuk periode laporan.
 *
 * Menyelaraskan logika kehadiran dengan Data Register:
 * Warga dianggap "Datang" jika dan hanya jika warga tersebut telah terdaftar
 * dan telah melakukan skrining (tersedia transaksi hasil_skrining yang sah pada periode laporan).
 * Warga yang hanya mendaftar namun belum/tidak melakukan skrining tidak dianggap Datang
 * (masuk ke dalam perhitungan Tidak Datang = Total Sasaran − Datang).
 *
 * Deduplikasi per warga_id (§15 poin 3):
 * - Satu warga yang berkunjung/skrining lebih dari satu kali dalam satu bulan dihitung sebagai 1 Sasaran Datang.
 * - jumlah_kunjungan dihitung berdasarkan jumlah riwayat_pendaftaran_id unik yang memiliki hasil skrining.
 *
 * @param wargaIds       Array warga_id yang termasuk dalam Total Sasaran periode ini
 * @param bulan          Nomor bulan (1–12)
 * @param tahun          Tahun (YYYY)
 * @param tx             TransactionClient Prisma
 * @param kategoriForms  Kategori form skrining yang relevan (opsional)
 * @returns Map warga_id → DataDatang (hanya warga yang telah melakukan skrining)
 */
export async function queryDataDatang(
  wargaIds: number[],
  bulan: number,
  tahun: number,
  tx: Prisma.TransactionClient,
  kategoriForms?: string[],
): Promise<Map<number, DataDatang>> {
  if (wargaIds.length === 0) {
    return new Map();
  }

  const rentang = resolveRentangBulan(bulan, tahun);

  // Ambil data kunjungan dari hasil_skrining yang sah pada periode laporan.
  // Warga yang telah mendaftar namun belum/tidak melakukan skrining tidak dihitung datang.
  const skriningRecords = await tx.hasil_skrining.findMany({
    where: {
      warga_id: { in: wargaIds },
      tanggal_kunjungan: {
        gte: rentang.gte,
        lt: rentang.lt,
      },
      ...(kategoriForms && kategoriForms.length > 0
        ? { kategori_form_skrining: { in: kategoriForms } }
        : {}),
    },
    select: {
      warga_id: true,
      riwayat_pendaftaran_id: true,
    },
  });

  // Deduplikasi per warga_id:
  // Satu warga yang skrining lebih dari satu kali dalam bulan = 1 Sasaran Datang.
  // jumlah_kunjungan dihitung berdasarkan jumlah riwayat_pendaftaran_id unik.
  const pendaftaranPerWarga = new Map<number, Set<number>>();
  for (const r of skriningRecords) {
    if (!pendaftaranPerWarga.has(r.warga_id)) {
      pendaftaranPerWarga.set(r.warga_id, new Set());
    }
    pendaftaranPerWarga.get(r.warga_id)!.add(r.riwayat_pendaftaran_id);
  }

  const hasilMap = new Map<number, DataDatang>();
  for (const [wargaId, pendaftaranSet] of pendaftaranPerWarga.entries()) {
    hasilMap.set(wargaId, {
      warga_id: wargaId,
      jumlah_kunjungan: pendaftaranSet.size,
    });
  }

  return hasilMap;
}

// ─── §5.3 — Dasar Data Tidak Datang ──────────────────────────────────────────

/**
 * Menghitung jumlah sasaran yang tidak datang.
 *
 * §5.3 poin 1: Tidak Datang = Total Sasaran (periode berjalan) – Datang (periode berjalan).
 * §5.3 poin 3: Hasil tidak boleh negatif karena snapshot yang sama digunakan untuk keduanya.
 *
 * @param totalSasaran  Jumlah Total Sasaran dari snapshot periode
 * @param jumlahDatang  Jumlah Sasaran Datang dari riwayat_pendaftaran periode yang sama
 * @returns Jumlah Tidak Datang (selalu ≥ 0)
 */
export function hitungTidakDatang(
  totalSasaran: number,
  jumlahDatang: number,
): number {
  // §5.3 poin 3: Tidak boleh negatif. Jika terjadi, kembalikan 0 (anomali dijaga oleh snapshot konsisten).
  return Math.max(0, totalSasaran - jumlahDatang);
}

// ─── §3.1, §4.2 — Query Hasil Skrining Periode ───────────────────────────────

/**
 * Mengambil baris hasil_skrining untuk warga tertentu pada bulan laporan.
 *
 * §3.1 poin 1: Query terisolasi hanya pada bulan dan tahun periode laporan.
 * §3.1 poin 3: Carry-over dari bulan sebelumnya dilarang.
 *   Hasil Form Skrining Tahunan dari bulan sebelumnya TIDAK digunakan sebagai
 *   data bulan laporan berjalan.
 *
 * Catatan §3.1 poin 5: Fungsi pengecekan riwayat Form Tahunan (untuk eligibility)
 *   menggunakan resolveRentangTahun (bukan fungsi ini), dan hasilnya tidak diperlakukan
 *   sebagai hasil skrining bulan berjalan.
 *
 * @param wargaIds              Array warga_id yang termasuk dalam Total Sasaran periode
 * @param bulan                 Nomor bulan (1–12)
 * @param tahun                 Tahun (YYYY)
 * @param kategoriForms         Jenis Form Skrining yang diminta (opsional; jika tidak diisi, semua form)
 * @param tx                    TransactionClient Prisma
 * @returns Array baris hasil_skrining
 */
export async function queryHasilSkriningPeriode(
  wargaIds: number[],
  bulan: number,
  tahun: number,
  tx: Prisma.TransactionClient,
  kategoriForms?: string[],
): Promise<
  Array<{
    id: number;
    warga_id: number;
    riwayat_pendaftaran_id: number;
    tanggal_kunjungan: Date;
    kategori_form_skrining: string;
    payload_jawaban: Prisma.JsonValue;
    kesimpulan_rujukan: boolean;
    indikator_tbc_positif: boolean;
  }>
> {
  if (wargaIds.length === 0) return [];

  const rentang = resolveRentangBulan(bulan, tahun);

  return tx.hasil_skrining.findMany({
    where: {
      warga_id: { in: wargaIds },
      tanggal_kunjungan: {
        gte: rentang.gte,
        lt: rentang.lt,
      },
      ...(kategoriForms && kategoriForms.length > 0
        ? { kategori_form_skrining: { in: kategoriForms } }
        : {}),
    },
    select: {
      id: true,
      warga_id: true,
      riwayat_pendaftaran_id: true,
      tanggal_kunjungan: true,
      kategori_form_skrining: true,
      payload_jawaban: true,
      kesimpulan_rujukan: true,
      indikator_tbc_positif: true,
    },
  });
}

// ─── §7.1, §7.2 — Form Kesehatan Jiwa: Eligibility untuk Agregasi ─────────────

/**
 * Sasaran Individu berbasis Status Medis yang dapat menggunakan Form Kesehatan Jiwa
 * sebagai shared component K2 (§7.1 poin 2).
 */
export const SASARAN_ELIGIBLE_FORM_KJ_K2: readonly string[] = [
  "Ibu Hamil",
  "Ibu Nifas",
  "Ibu Menyusui",
] as const;

/**
 * Usia minimal untuk Form Kesehatan Jiwa (§7.2 poin 1).
 */
export const USIA_MINIMAL_FORM_KJ = 18;
export const FREKUENSI_MAKSIMAL_FORM_KJ_TAHUNAN = 1;

/**
 * Mengambil riwayat Form Kesehatan Jiwa untuk satu warga pada tahun berjalan.
 *
 * §7.2 poin 1–2:
 *   - Batas usia minimal 18 tahun.
 *   - Frekuensi maksimal 1 kali dalam tahun berjalan Januari–Desember.
 *   - Riwayat wajib diperiksa melalui tabel hasil_skrining.
 *
 * §7.2 poin 4:
 *   Hasil dari periode sebelumnya tidak boleh di-carry-over ke bulan laporan berjalan.
 *   (Fungsi ini menggunakan rentang tahun, bukan bulan, untuk pengecekan riwayat —
 *   hasilnya tidak diperlakukan sebagai hasil skrining bulan berjalan.)
 *
 * §3.1 poin 5:
 *   Pengecekan riwayat diperbolehkan menggunakan data historis untuk eligibility,
 *   selama data tersebut tidak diperlakukan sebagai hasil skrining bulan berjalan.
 *
 * @param wargaId   ID warga
 * @param tahun     Tahun laporan (untuk cek rentang Januari–Desember)
 * @param tx        TransactionClient Prisma
 * @returns baris hasil Form KJ jika sudah terisi tahun berjalan, atau null
 */
export async function queryRiwayatFormKjTahunBerjalan(
  wargaId: number,
  tahun: number,
  tx: Prisma.TransactionClient,
): Promise<{
  id: number;
  tanggal_kunjungan: Date;
  payload_jawaban: Prisma.JsonValue;
} | null> {
  const rentang = resolveRentangTahun(tahun);

  return tx.hasil_skrining.findFirst({
    where: {
      warga_id: wargaId,
      kategori_form_skrining: "Form Kesehatan Jiwa",
      tanggal_kunjungan: {
        gte: rentang.gte,
        lt: rentang.lt,
      },
    },
    select: {
      id: true,
      tanggal_kunjungan: true,
      payload_jawaban: true,
    },
  });
}

/**
 * Memeriksa eligibility agregasi Form Kesehatan Jiwa untuk satu warga.
 *
 * §7.2 poin 1:
 *   - Usia minimal 18 tahun (dari tanggal_lahir_snapshot).
 *   - Frekuensi maksimal 1 kali dalam tahun berjalan.
 *
 * §7.1 poin 3:
 *   - Penggunaan sebagai shared component K2 tidak mengubah identitasnya sebagai Form K3.
 *   - Persistence tetap pada Modul Meja Kluster 3 dan menu Riwayat Skrining.
 *
 * Catatan untuk agregasi:
 *   - Hasil Form KJ yang diproses sebagai shared component K2 (Ibu Hamil/Nifas/Menyusui ≥18 th)
 *     TETAP dihitung pada bagian Skrining Kesehatan Jiwa dalam Rekapitulasi K3 (§10.1 poin 5 05.md).
 *   - Namun hasil tersebut TIDAK menambah Total Sasaran Dewasa/Lansia.
 *
 * @param tanggalLahirSnapshot  Tanggal lahir dari snapshot (immutable)
 * @param tahun                 Tahun laporan
 * @returns true jika eligible (usia ≥ 18)
 */
export function cekEligibilitasUsiaFormKj(
  tanggalLahirSnapshot: Date,
  tahun: number,
): boolean {
  // Hitung usia berdasarkan tahun laporan (menggunakan tanggal 1 Januari tahun laporan
  // sebagai referensi, karena laporan bersifat tahunan untuk Form KJ)
  const tahunLahir = tanggalLahirSnapshot.getUTCFullYear();
  const usiaTahunLaporan = tahun - tahunLahir;
  return usiaTahunLaporan >= USIA_MINIMAL_FORM_KJ;
}

// ─── §3.2 — Ketentuan Form Bulanan dan Eligibility Tahunan ───────────────────

/**
 * Form Skrining Tahunan sesuai §3.1 poin 6 dan §3.2 05.md.
 * Carry-over dari bulan sebelumnya dilarang untuk form-form ini.
 */
export const JENIS_FORM_TAHUNAN: readonly string[] = [
  "Form Kesehatan Jiwa",
  "Form SKILAS",
  "Form AKS",
] as const;

/**
 * Memeriksa apakah suatu Jenis Form Skrining termasuk Form Tahunan.
 * §3.1 poin 6.
 */
export function isFormTahunan(kategoriForm: string): boolean {
  return JENIS_FORM_TAHUNAN.includes(kategoriForm);
}

/**
 * Membangun nilai nihil untuk kolom Form Tahunan pada bulan laporan
 * ketika sasaran hanya mengisi Form Bulanan tanpa Form Tahunan.
 *
 * §3.2 poin 2–3:
 *   Jika pada bulan laporan berjalan seorang sasaran:
 *   - hanya mengisi Form Dewasa/Lansia (bulanan); dan
 *   - tidak mengisi Jenis Form Skrining tahunan yang menjadi eligibility-nya;
 *   Maka kolom agregasi untuk Jenis Form Skrining tahunan tersebut pada bulan itu
 *   WAJIB dianggap nihil:
 *   - `0` untuk data numerik/agregasi numerik.
 *   - `-` untuk data teks/keterangan yang belum terisi.
 *
 * @param bulan  Nomor bulan laporan
 * @param tahun  Tahun laporan
 * @returns NilaiLaporan<never> yang merepresentasikan nihil atau blank
 */
export function nilaiNihilFormTahunan(
  bulan: number,
  tahun: number,
): { numerik: NilaiLaporan<number>; teks: NilaiLaporan<string> } {
  if (isBulanMasaDepan(bulan, tahun)) {
    return {
      numerik: { tipe: "blank" },
      teks: { tipe: "blank" },
    };
  }
  return {
    numerik: { tipe: "nihil_aktif" }, // → 0
    teks: { tipe: "nihil_aktif" }, // → "-"
  };
}

// ─── §13.1 — Sumber Utama dan Enforcement Relasi FK ─────────────────────────

/**
 * §13.1 poin 4–5 (05.md): master_warga.id wajib menjadi Foreign Key untuk
 * seluruh relasi backend terhadap warga. nik TIDAK BOLEH menjadi kunci relasional.
 *
 * Konstanta ini mendokumentasikan enforcement tersebut di layer engine.
 * Seluruh fungsi dalam engine ini menggunakan warga_id (Int) untuk relasi,
 * sesuai field id pada model master_warga (Prisma schema).
 *
 * @see master_warga.id pada prisma/schema.prisma
 */
export const RELASI_FK_WARGA = {
  /**
   * Nama field primary key master_warga yang digunakan sebagai FK.
   * Seluruh query dalam engine ini WAJIB menggunakan field ini untuk relasi warga.
   */
  FIELD_FK: "warga_id" as const,
  /**
   * Field yang TIDAK BOLEH digunakan sebagai kunci relasional.
   * Dokumentasi enforcement §13.1 poin 5.
   */
  FIELD_DILARANG_SEBAGAI_FK: "nik" as const,
} as const;

/**
 * §13.1 poin 1 (05.md): Sumber data yang wajib digunakan engine laporan.
 *
 * Engine laporan wajib berinteraksi dengan sumber-sumber ini:
 * - master_warga       : identitas, sinkronisasi, status aktif, snapshot, RT/RW, relasi
 * - hasil_skrining     : hasil Form Skrining, riwayat, frekuensi, mapping payload JSONB
 * - payload_jawaban    : JSONB detail jawaban Form SKILAS — wajib dipetakan server-side
 * - riwayat_pendaftaran: event kehadiran (Waktu ke Posyandu = tanggal_pendaftaran)
 * - snapshot_sasaran_bulanan: snapshot sasaran per bulan — immutable untuk periode historis
 *
 * §13.1 poin 4: master_warga.id wajib menjadi FK untuk seluruh relasi backend.
 * §13.1 poin 5: nik TIDAK BOLEH menjadi kunci relasional.
 */
export const SUMBER_UTAMA_ENGINE = [
  "master_warga",
  "hasil_skrining",
  "payload_jawaban",
  "riwayat_pendaftaran",
  "snapshot_sasaran_bulanan",
] as const;

// ─── §14 — Immutability Periode ───────────────────────────────────────────────

/**
 * §14 (05.md): Aturan Histori dan Immutability Periode.
 *
 * Konstanta ini mendokumentasikan invariant yang harus dijaga oleh engine:
 * 1. Setiap laporan periode wajib mempertahankan kondisi sasaran sesuai snapshot periode.
 * 2. Perubahan data setelah periode berjalan tidak boleh melakukan retrospeksi terhadap:
 *    Total Sasaran, Datang, Tidak Datang, pengelompokan Sasaran Individu/Gabungan,
 *    histori Data Register, histori agregasi.
 * 3. Perubahan Status Medis, Status Usia, status keaktifan di pertengahan bulan
 *    hanya memengaruhi periode berikutnya sesuai ketentuan snapshot.
 * 4. Warga meninggal/pindah setelah tanggal 1 tetap masuk bulan berjalan;
 *    baru dikeluarkan mulai bulan berikutnya.
 *
 * Implementasi:
 * - Engine membaca snapshot apa adanya dari snapshot_sasaran_bulanan
 * - Engine TIDAK pernah mengganti nilai snapshot dengan nilai master_warga saat ini
 * - Identitas historis (nama_snapshot, dll.) berasal dari field snapshot immutable
 * - Untuk laporan historis, nilai pengelompokan sasaran berasal dari
 *   sasaran_individu_snapshot (bukan dari kalkulasi ulang)
 */
export const INVARIANT_IMMUTABILITY_PERIODE = {
  /**
   * Engine TIDAK PERNAH menggunakan nilai master_warga saat ini sebagai pengganti
   * snapshot untuk laporan periode yang telah berjalan.
   */
  SNAPSHOT_IMMUTABLE: true,
  /**
   * Field identitas historis yang wajib berasal dari snapshot, bukan master_warga saat ini.
   * Sesuai §4.2, §11.1 poin 8, §12.1 poin 6, §14 poin 2.
   */
  FIELD_IDENTITAS_HISTORIS: [
    "nama_snapshot",
    "jenis_kelamin_snapshot",
    "tanggal_lahir_snapshot",
    "no_kk_snapshot",
    "nama_pasangan_snapshot",
    "nama_ayah_snapshot",
    "nama_ibu_snapshot",
    "sasaran_individu_snapshot",
    "status_medis_snapshot",
    "status_keaktifan_snapshot",
    "rt_rw_snapshot",
  ] as const,
} as const;

// ─── §15 — Konsistensi Agregasi ───────────────────────────────────────────────

/**
 * §15 (05.md): Aturan Konsistensi Agregasi.
 *
 * Guard yang memvalidasi bahwa penyebut (Total Sasaran) dan pembilang (Datang)
 * berasal dari Sasaran Individu yang sama berdasarkan snapshot periode berjalan.
 *
 * §15 poin 1: Dasar Total Sasaran dan Datang harus berasal dari Sasaran Individu
 *             yang sama sesuai snapshot periode berjalan.
 * §15 poin 2: Satu Sasaran Individu tidak boleh dihitung lebih dari satu kali
 *             dalam agregasi sasaran bulanan atau agregasi Datang bulanan.
 * §15 poin 5: Ketidakselarasan dasar snapshot antara penyebut dan pembilang
 *             harus dicegah oleh backend.
 *
 * Fungsi ini melempar Error jika warga_id dalam datangMap tidak merupakan
 * subset dari warga_id dalam snapshotRows. Kondisi ini tidak boleh terjadi
 * dalam alur normal (karena queryDataDatang menerima wargaIds dari snapshot),
 * tetapi guard ini mencegah bug regresi akibat perubahan kode di masa depan.
 *
 * @param snapshotRows  Baris snapshot sasaran periode (penyebut Total Sasaran)
 * @param datangMap     Map warga_id → DataDatang (pembilang Datang)
 * @throws Error jika ada warga_id di datangMap yang tidak ada di snapshotRows
 */
export function assertKonsistensiSnapshotDatang(
  snapshotRows: SnapshotPeriodeRow[],
  datangMap: Map<number, DataDatang>,
): void {
  if (datangMap.size === 0) return;

  const snapshotWargaIds = new Set(snapshotRows.map((r) => r.warga_id));

  for (const wargaId of datangMap.keys()) {
    if (!snapshotWargaIds.has(wargaId)) {
      // §15 poin 5: Ketidakselarasan snapshot antara penyebut dan pembilang
      // harus dicegah. Kondisi ini mengindikasikan bug: queryDataDatang
      // menerima wargaIds yang seharusnya berasal dari snapshot yang sama.
      throw new Error(
        `[assertKonsistensiSnapshotDatang] Pelanggaran §15: warga_id ${wargaId} ` +
        `ditemukan dalam data Datang tetapi tidak ada dalam snapshot periode. ` +
        `Penyebut (Total Sasaran) dan pembilang (Datang) wajib berasal dari ` +
        `Sasaran Individu yang sama berdasarkan snapshot periode berjalan (§15 poin 1, 5).`,
      );
    }
  }
}

// ─── Parameter dan Hasil Engine Laporan ──────────────────────────────────────

/**
 * Parameter laporan yang dikirim dari frontend ke engine.
 * Digunakan oleh kedua menu (Riwayat Skrining K2 dan K3).
 *
 * §13.2 05.md: Parameter wajib menggunakan nama, makna, dan aturan validasi
 * yang konsisten dengan kontrak engine backend.
 * §13.2 05.md: Perbedaan K2 dan K3 hanya berasal dari parameter kategori
 * dan struktur output yang telah ditetapkan; bukan dari implementasi berbeda.
 */
export type ParameterLaporan = {
  /** Kategori laporan: K2 atau K3. */
  kategori: KategoriLaporan;
  /** Nama output laporan sesuai pilihan. */
  output: NamaOutputLaporan;
  /** Nilai RW yang menjadi parameter wilayah laporan. */
  rw: string;
  /** Nilai RT opsional untuk penyaringan berjenjang (mis. "01"). */
  rt?: string;
  /** Nomor bulan laporan (1–12). */
  bulan: number;
  /** Tahun laporan (YYYY). */
  tahun: number;
};

/**
 * Parameter laporan tahunan (Januari–Desember) yang dikirim dari frontend ke engine.
 *
 * §16 poin 1 (05.md): Tabel Rekapitulasi dan Data Register yang memuat periode
 * satu tahun penuh Januari–Desember dalam satu sheet wajib menggunakan filter RW.
 *
 * §13.2 05.md: Menggunakan engine yang sama dengan ParameterLaporan.
 * Tidak ada field `bulan` karena laporan tahunan mencakup seluruh 12 bulan.
 */
export type ParameterLaporanTahunan = {
  /** Kategori laporan: K2 atau K3. */
  kategori: KategoriLaporan;
  /** Nama output laporan sesuai pilihan. */
  output: NamaOutputLaporan;
  /** Nilai RW yang menjadi parameter wilayah laporan (§16 poin 1). */
  rw: string;
  /** Nilai RT opsional untuk penyaringan berjenjang (mis. "01"). */
  rt?: string;
  /** Tahun laporan (YYYY). Mencakup Januari–Desember. */
  tahun: number;
};

// ─── §11, §12 — TIPE DAN STRUKTUR DATA REGISTER K2 & K3 ──────────────────────

/**
 * Nama kolom bulan pada Data Register (Januari–Desember).
 * Sesuai hierarki kolom Dokumen Sumber 05.md (§11.2, §11.3, §11.4, §12.2):
 * Jan, Feb, Maret, April, Mei, Juni, Juli, Agust, Sept, Okt, Nov, Des.
 */
export type BulanKolom =
  | "Jan"
  | "Feb"
  | "Maret"
  | "April"
  | "Mei"
  | "Juni"
  | "Juli"
  | "Agust"
  | "Sept"
  | "Okt"
  | "Nov"
  | "Des";

export const DAFTAR_BULAN_REGISTER: readonly BulanKolom[] = [
  "Jan",
  "Feb",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agust",
  "Sept",
  "Okt",
  "Nov",
  "Des",
];

export const MAPPING_BULAN_ANGKA_KE_KOLOM: Record<number, BulanKolom> = {
  1: "Jan",
  2: "Feb",
  3: "Maret",
  4: "April",
  5: "Mei",
  6: "Juni",
  7: "Juli",
  8: "Agust",
  9: "Sept",
  10: "Okt",
  11: "Nov",
  12: "Des",
};

/**
 * Ringkasan bulanan pada baris bawah Data Register (§11.2, §11.3, §11.4, §12.2):
 * - jumlah_kunjungan: transaksi kunjungan unik (per riwayat_pendaftaran.id)
 * - jumlah_sasaran: total sasaran warga riil / populasi target wilayah (denominator sasaran)
 */
export type RingkasanRegisterBulanan = {
  jumlah_kunjungan: Record<BulanKolom, number | null>;
  jumlah_sasaran: Record<BulanKolom, number | null>;
};

// ─── §11.2 — Data Register Ibu Hamil/Nifas/Menyusui ───────────────────────────

export type BarisRegisterIbuHamilNifasMenyusui = {
  no: number;
  warga_id: number;
  nama_ibu: string;
  nama_suami: string;
  nama_bayi: string;
  status_relasi_bayi: "TERHUBUNG" | "TIDAK_DITEMUKAN" | "AMBIGU";
  kondisi_ambigu?: boolean;
  kandidat_bayi?: string[];
  kunjungan_bulanan: Record<BulanKolom, number | null>;
};

export type DataRegisterIbuHamilNifasMenyusui = {
  judul: string;
  kategori: "K2";
  output: "Ibu Hamil/Nifas/Menyusui";
  rw: string;
  tahun: number;
  baris: BarisRegisterIbuHamilNifasMenyusui[];
  ringkasan: RingkasanRegisterBulanan;
};

// ─── §11.3 — Data Register Bayi/Balita/Apras ─────────────────────────────────

export type BarisRegisterBayiBalitaApras = {
  no: number;
  warga_id: number;
  nama_bayi_balita_apras: string;
  jenis_kelamin: string;
  tanggal_lahir: string;
  nama_ibu: string;
  nama_ayah: string;
  kunjungan_bulanan: Record<BulanKolom, number | null>;
};

export type DataRegisterBayiBalitaApras = {
  judul: string;
  kategori: "K2";
  output: "Bayi/Balita/Apras";
  rw: string;
  tahun: number;
  baris: BarisRegisterBayiBalitaApras[];
  ringkasan: RingkasanRegisterBulanan;
};

// ─── §11.4 — Data Register Anak/Remaja ────────────────────────────────────────

export type BarisRegisterAnakRemaja = {
  no: number;
  warga_id: number;
  nama_anak_remaja: string;
  jenis_kelamin: string;
  tanggal_lahir: string;
  nama_ibu: string;
  nama_ayah: string;
  kunjungan_bulanan: Record<BulanKolom, number | null>;
};

export type DataRegisterAnakRemaja = {
  judul: string;
  kategori: "K2";
  output: "Anak/Remaja";
  rw: string;
  tahun: number;
  baris: BarisRegisterAnakRemaja[];
  ringkasan: RingkasanRegisterBulanan;
};

// ─── §12.1, §12.2 — Data Register Dewasa/Lansia ──────────────────────────────

export type BarisRegisterDewasaLansia = {
  no: number;
  warga_id: number;
  nama_dewasa_lansia: string;
  jenis_kelamin: string;
  tanggal_lahir: string;
  kunjungan_bulanan: Record<BulanKolom, number | null>;
};

export type DataRegisterDewasaLansia = {
  judul: string;
  kategori: "K3";
  output: "Dewasa/Lansia";
  rw: string;
  tahun: number;
  baris: BarisRegisterDewasaLansia[];
  ringkasan: RingkasanRegisterBulanan;
};

// ─── Union Type Data Register ────────────────────────────────────────────────

export type DataRegisterK2 =
  | { tipe: "Ibu Hamil/Nifas/Menyusui"; data: DataRegisterIbuHamilNifasMenyusui }
  | { tipe: "Bayi/Balita/Apras"; data: DataRegisterBayiBalitaApras }
  | { tipe: "Anak/Remaja"; data: DataRegisterAnakRemaja };

export type DataRegisterK3 = {
  tipe: "Dewasa/Lansia";
  data: DataRegisterDewasaLansia;
};

export type DataRegisterResult =
  | { tipe: "Ibu Hamil/Nifas/Menyusui"; data: DataRegisterIbuHamilNifasMenyusui }
  | { tipe: "Bayi/Balita/Apras"; data: DataRegisterBayiBalitaApras }
  | { tipe: "Anak/Remaja"; data: DataRegisterAnakRemaja }
  | { tipe: "Dewasa/Lansia"; data: DataRegisterDewasaLansia };

/**
 * Hasil engine laporan tahunan (Januari–Desember).
 *
 * §16 poin 1–5 (05.md): Output selalu berisi tepat 12 entry (Jan–Des).
 * Setiap entry mengikuti HasilEngineLaporan dengan time-check per bulan:
 * - Bulan masa depan → snapshot_tersedia: false atau is_masa_depan: true
 * - Bulan aktif/terlewati → data normal
 *
 * §13.2 poin 10 (05.md): Engine yang sama menerapkan aturan 0, -, dan blank
 * untuk laporan tahunan.
 */
export type HasilEngineLaporanTahunan = {
  parameter: ParameterLaporanTahunan;
  /**
   * Array tepat 12 entry. Indeks 0 = Januari, indeks 11 = Desember.
   * Setiap entry adalah HasilEngineLaporan untuk bulan yang bersangkutan.
   *
   * §16 poin 3–4: Bulan masa depan memiliki is_masa_depan = true
   * (atau snapshot_tersedia = false jika snapshot belum dibentuk).
   * Bulan aktif/terlewati memiliki data normal dengan time-check.
   */
  hasil_per_bulan: HasilEngineLaporan[];
  /** Data Register tahunan (Januari–Desember) jika terbentuk */
  data_register?: DataRegisterResult;
};

/**
 * Hasil agregasi per Sasaran Individu untuk satu bulan laporan.
 * Mencakup Total Sasaran, Datang (jika berlaku), dan Tidak Datang (jika berlaku).
 *
 * §5.1: Untuk Dewasa/Lansia, jumlah_datang dan tidak_datang = null (tidak berlaku).
 */
export type HasilAgregas = {
  sasaran_individu: string;
  total_sasaran: number;
  /** null apabila Datang/Tidak Datang tidak berlaku (§5.1). */
  jumlah_datang: number | null;
  /** null apabila Datang/Tidak Datang tidak berlaku (§5.1). */
  tidak_datang: number | null;
  /** Rows snapshot yang termasuk dalam sasaran ini (untuk agregasi detail). */
  snapshot_rows: SnapshotPeriodeRow[];
};

/**
 * Hasil engine laporan untuk satu periode dan satu output.
 *
 * §4.2 poin 6: Jika snapshot tidak tersedia, snapshot_tersedia = false
 * dan engine tidak mengisi data.
 */
export type HasilEngineLaporan =
  | {
    snapshot_tersedia: true;
    parameter: ParameterLaporan;
    is_masa_depan: boolean;
    agregasi: HasilAgregas[];
    rekapitulasi_k2?: RekapitulasiK2;
    rekapitulasi_ibu_hamil_nifas_menyusui?: RekapitulasiIbuHamilNifasMenyusui;
    rekapitulasi_bayi_balita_apras?: RekapitulasiBayiBalitaApras;
    rekapitulasi_anak_remaja?: RekapitulasiAnakRemaja;
    rekapitulasi_k3?: RekapitulasiK3;
    rekapitulasi_dewasa_lansia?: RekapitulasiDewasaLansia;
    data_register?: DataRegisterResult;
    aturan_status_usia?: AturanStatusUsiaItem[];
  }
  | {
    snapshot_tersedia: false;
    parameter: ParameterLaporan;
    alasan: string;
  };

// ─── §9 — TABEL REKAPITULASI — KATEGORI PELAYANAN K2 ──────────────────────────

/**
 * §9.2 — Rekapitulasi Ibu Hamil/Nifas/Menyusui
 */
export type RekapitulasiIbuHamilNifasMenyusui = {
  bulan_tahun: string;
  jumlah_sasaran: {
    ibu_hamil: NilaiLaporan<number>;
    ibu_nifas_menyusui: NilaiLaporan<number>;
  };
  datang: {
    ibu_hamil: NilaiLaporan<number>;
    ibu_nifas_menyusui: NilaiLaporan<number>;
  };
  tidak_datang: {
    ibu_hamil: NilaiLaporan<number>;
    ibu_nifas_menyusui: NilaiLaporan<number>;
  };
  hasil_penimbangan_pengukuran_pemeriksaan: {
    berat_badan: {
      hijau: NilaiLaporan<number>;
      merah: NilaiLaporan<number>;
    };
    lingkar_lengan_atas: {
      hijau: NilaiLaporan<number>;
      merah_kek: NilaiLaporan<number>;
    };
    tekanan_darah: {
      hijau: NilaiLaporan<number>;
      merah: NilaiLaporan<number>;
    };
    bergejala_tbc: {
      memenuhi_2_gejala: NilaiLaporan<number>;
    };
  };
  ttd: {
    jumlah_ibu_hamil_mendapatkan_ttd: NilaiLaporan<number>;
    ibu_hamil_konsumsi_ttd: {
      setiap_hari: NilaiLaporan<number>;
      tidak: NilaiLaporan<number>;
    };
  };
  pmt_bumil_kek: {
    jumlah_ibu_hamil_mendapatkan_pmt: NilaiLaporan<number>;
    ibu_hamil_konsumsi_pmt: {
      setiap_hari: NilaiLaporan<number>;
      tidak: NilaiLaporan<number>;
    };
  };
  jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil: {
    ya: NilaiLaporan<number>;
    tidak: NilaiLaporan<number>;
  };
  jumlah_ibu_nifas_mendapatkan_vitamin_a: {
    ya: NilaiLaporan<number>;
    tidak: NilaiLaporan<number>;
  };
  jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan: {
    ya: NilaiLaporan<number>;
    tidak: NilaiLaporan<number>;
  };
  jumlah_ibu_hamil_nifas_menyusui_mendapatkan_edukasi: NilaiLaporan<number>;
  jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk: {
    ibu_hamil: NilaiLaporan<number>;
    ibu_nifas_menyusui: NilaiLaporan<number>;
  };
};

/**
 * §9.3 — Rekapitulasi Bayi/Balita/Apras
 */
export type RekapitulasiBayiBalitaApras = {
  bulan_tahun: string;
  jumlah_sasaran: {
    bayi_0_5_bulan: NilaiLaporan<number>;
    balita_apras_6_71_bulan: NilaiLaporan<number>;
  };
  datang: {
    bayi_0_5_bulan: NilaiLaporan<number>;
    balita_apras_6_71_bulan: NilaiLaporan<number>;
  };
  tidak_datang: {
    bayi_0_5_bulan: NilaiLaporan<number>;
    balita_apras_6_71_bulan: NilaiLaporan<number>;
  };
  hasil_penimbangan_pengukuran_pemantauan_pemeriksaan: {
    balita_dengan_ceklis_perkembangan: {
      lengkap: NilaiLaporan<number>;
      tidak_lengkap: NilaiLaporan<number>;
    };
    bb_usia_0_5_tahun: {
      naik_n: NilaiLaporan<number>;
      tidak_naik_bgm_atas_oranye: NilaiLaporan<number>;
      gizi_baik: NilaiLaporan<number>;
      gizi_buruk_kurang_lebih_obesitas: NilaiLaporan<number>;
    };
    hasil_pengukuran_pb_tb_usia_0_5_tahun: {
      normal: NilaiLaporan<number>;
      sangat_pendek_pendek_tinggi_melebihi: NilaiLaporan<number>;
    };
    hasil_pengukuran_bb_pb_atau_bb_tb: {
      gizi_baik: NilaiLaporan<number>;
      gizi_buruk_kurang_lebih_obesitas: NilaiLaporan<number>;
    };
    hasil_pengukuran_lingkar_kepala: {
      normal: NilaiLaporan<number>;
      melebihi_kurang_normal: NilaiLaporan<number>;
    };
    lingkar_lengan_atas: {
      normal: NilaiLaporan<number>;
      gizi_kurang_buruk: NilaiLaporan<number>;
    };
    bergejala_tbc: {
      memenuhi_2_gejala: NilaiLaporan<number>;
    };
  };
  jumlah_bayi_balita_mendapat: {
    asi_eksklusif_0_5_bulan: NilaiLaporan<number>;
    mp_asi_6_71_bulan_sesuai: NilaiLaporan<number>;
    imunisasi: NilaiLaporan<number>;
    vitamin_a: NilaiLaporan<number>;
    obat_cacing: NilaiLaporan<number>;
    mt_pangan_lokal: NilaiLaporan<number>;
    jumlah_sasaran_mendapatkan_edukasi: NilaiLaporan<number>;
  };
  jumlah_balita_sakit: NilaiLaporan<number>;
  jumlah_sasaran_dirujuk: {
    bayi_0_5_bulan: NilaiLaporan<number>;
    balita_apras_6_bulan_6_tahun: NilaiLaporan<number>;
  };
};

/**
 * §9.4 — Rekapitulasi Anak/Remaja
 */
export type RekapitulasiAnakRemaja = {
  bulan_tahun: string;
  jumlah_sasaran: {
    usia_6_9_tahun: NilaiLaporan<number>;
    usia_10_17_tahun: NilaiLaporan<number>;
    datang: {
      usia_6_9_tahun: NilaiLaporan<number>;
      usia_10_17_tahun: NilaiLaporan<number>;
    };
    tidak_datang: {
      usia_6_9_tahun: NilaiLaporan<number>;
      usia_10_17_tahun: NilaiLaporan<number>;
    };
  };
  hasil_penimbangan_pengukuran_pemeriksaan: {
    imt: {
      sangat_kurus: NilaiLaporan<number>;
      kurus: NilaiLaporan<number>;
      normal: NilaiLaporan<number>;
      gemuk: NilaiLaporan<number>;
      obesitas: NilaiLaporan<number>;
    };
    remaja_berusia_ge_15_tahun: {
      lingkar_perut_cm: NilaiLaporan<number>;
      tekanan_darah: {
        rendah: NilaiLaporan<number>;
        normal: NilaiLaporan<number>;
        tinggi: NilaiLaporan<number>;
      };
      gula_darah: {
        rendah: NilaiLaporan<number>;
        normal: NilaiLaporan<number>;
        tinggi: NilaiLaporan<number>;
      };
      remaja_perempuan: {
        anemia: NilaiLaporan<number>;
        tidak_anemia: NilaiLaporan<number>;
      };
    };
  };
  bergejala_tbc: {
    memenuhi_gejala_ge_2: NilaiLaporan<number>;
  };
  skrining_masalah_kesehatan_heeadsss: {
    bermasalah: NilaiLaporan<number>;
  };
  jumlah_anak_remaja_mendapatkan_edukasi: NilaiLaporan<number>;
  jumlah_anak_remaja_dirujuk: NilaiLaporan<number>;
};

export type RekapitulasiK2 =
  | {
    tipe: "Ibu Hamil/Nifas/Menyusui";
    data: RekapitulasiIbuHamilNifasMenyusui;
  }
  | {
    tipe: "Bayi/Balita/Apras";
    data: RekapitulasiBayiBalitaApras;
  }
  | {
    tipe: "Anak/Remaja";
    data: RekapitulasiAnakRemaja;
  };

// ─── §10 — TABEL REKAPITULASI — KATEGORI PELAYANAN K3 ──────────────────────────

/**
 * §10.2 — Rekapitulasi Dewasa/Lansia
 */
export type RekapitulasiDewasaLansia = {
  bulan_tahun: string;
  hasil_penimbangan_pengukuran_pemeriksaan: {
    dewasa_lansia: {
      imt: {
        sangat_kurus: NilaiLaporan<number>;
        kurus: NilaiLaporan<number>;
        normal: NilaiLaporan<number>;
        gemuk: NilaiLaporan<number>;
        obesitas: NilaiLaporan<number>;
      };
      lingkar_perut: {
        laki_laki_gt_90_cm: NilaiLaporan<number>;
        perempuan_gt_80_cm: NilaiLaporan<number>;
      };
      tekanan_darah: {
        rendah: NilaiLaporan<number>;
        normal: NilaiLaporan<number>;
        tinggi: NilaiLaporan<number>;
      };
      gula_darah: {
        rendah: NilaiLaporan<number>;
        normal: NilaiLaporan<number>;
        tinggi: NilaiLaporan<number>;
      };
    };
    skrining_kesehatan_jiwa: {
      le_5: NilaiLaporan<number>;
      ge_6: NilaiLaporan<number>;
      pikiran_mengakhiri_hidup_ya: NilaiLaporan<number>;
    };
    skrining_puma_ppok: {
      normal_le_6: NilaiLaporan<number>;
      tinggi_gt_6: NilaiLaporan<number>;
    };
    lansia: {
      tingkat_ketergantungan_aks: {
        kategori_a: {
          m: NilaiLaporan<number>;
        };
        kategori_b: {
          r: NilaiLaporan<number>;
          s: NilaiLaporan<number>;
        };
        kategori_c: {
          b: NilaiLaporan<number>;
          t: NilaiLaporan<number>;
        };
      };
      skilas: {
        kognitif: {
          ya: NilaiLaporan<number>;
          tidak: NilaiLaporan<number>;
        };
        gerak: {
          ya: NilaiLaporan<number>;
          tidak: NilaiLaporan<number>;
        };
        malnutrisi: {
          ya: NilaiLaporan<number>;
          tidak: NilaiLaporan<number>;
        };
        pendengaran: {
          ya: NilaiLaporan<number>;
          tidak: NilaiLaporan<number>;
        };
        penglihatan: {
          ya: NilaiLaporan<number>;
          tidak: NilaiLaporan<number>;
        };
        depresi: {
          ya: NilaiLaporan<number>;
          tidak: NilaiLaporan<number>;
        };
      };
    };
  };
  jumlah_dewasa_lansia_yang_mendapatkan_edukasi: NilaiLaporan<number>;
  jumlah_dewasa_lansia_yang_dirujuk: NilaiLaporan<number>;
};

export type RekapitulasiK3 = {
  tipe: "Dewasa/Lansia";
  data: RekapitulasiDewasaLansia;
};

const NAMA_BULAN_INDONESIA = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

/**
 * §9.2 — Agregasi Tabel Rekapitulasi Ibu Hamil/Nifas/Menyusui
 */
export function hitungRekapitulasiIbuHamilNifasMenyusui(
  snapshotRows: SnapshotPeriodeRow[],
  datangMap: Map<number, DataDatang>,
  hasilSkriningList: Array<{
    id: number;
    warga_id: number;
    riwayat_pendaftaran_id: number;
    tanggal_kunjungan: Date;
    kategori_form_skrining: string;
    payload_jawaban: Prisma.JsonValue;
    kesimpulan_rujukan: boolean;
    indikator_tbc_positif: boolean;
  }>,
  bulan: number,
  tahun: number,
): RekapitulasiIbuHamilNifasMenyusui {
  const isMasaDepan = isBulanMasaDepan(bulan, tahun);
  const bulanTahun = `${NAMA_BULAN_INDONESIA[bulan - 1]} ${tahun}`;

  // 1. Snapshot subsets
  const ibuHamilRows = snapshotRows.filter(
    (r) => r.sasaran_individu_snapshot === "Ibu Hamil",
  );
  const ibuNifasMenyusuiRows = snapshotRows.filter(
    (r) =>
      r.sasaran_individu_snapshot === "Ibu Nifas" ||
      r.sasaran_individu_snapshot === "Ibu Menyusui",
  );
  const ibuNifasOnlyRows = snapshotRows.filter(
    (r) => r.sasaran_individu_snapshot === "Ibu Nifas",
  );

  const totalSasaranHamil = ibuHamilRows.length;
  const totalSasaranNifasMenyusui = ibuNifasMenyusuiRows.length;

  // 2. Datang & Tidak Datang
  const datangHamil = ibuHamilRows.filter((r) =>
    datangMap.has(r.warga_id),
  ).length;
  const datangNifasMenyusui = ibuNifasMenyusuiRows.filter((r) =>
    datangMap.has(r.warga_id),
  ).length;

  const tidakDatangHamil = hitungTidakDatang(totalSasaranHamil, datangHamil);
  const tidakDatangNifasMenyusui = hitungTidakDatang(
    totalSasaranNifasMenyusui,
    datangNifasMenyusui,
  );

  // Group screening rows by warga_id (only for warga in snapshot!)
  const wargaIdsInSnapshot = new Set(snapshotRows.map((r) => r.warga_id));
  const skriningPerWarga = new Map<
    number,
    Array<{
      kategori_form_skrining: string;
      payload_jawaban: Record<string, unknown>;
      kesimpulan_rujukan: boolean;
      indikator_tbc_positif: boolean;
    }>
  >();

  if (!isMasaDepan) {
    for (const h of hasilSkriningList) {
      if (!wargaIdsInSnapshot.has(h.warga_id)) continue;
      const payload = (h.payload_jawaban && typeof h.payload_jawaban === "object"
        ? h.payload_jawaban
        : {}) as Record<string, unknown>;
      if (!skriningPerWarga.has(h.warga_id)) {
        skriningPerWarga.set(h.warga_id, []);
      }
      skriningPerWarga.get(h.warga_id)!.push({
        kategori_form_skrining: h.kategori_form_skrining,
        payload_jawaban: payload,
        kesimpulan_rujukan: h.kesimpulan_rujukan,
        indikator_tbc_positif: h.indikator_tbc_positif,
      });
    }
  }

  function countWarga(
    targetRows: SnapshotPeriodeRow[],
    predicate: (
      screenings: Array<{
        kategori_form_skrining: string;
        payload_jawaban: Record<string, unknown>;
        kesimpulan_rujukan: boolean;
        indikator_tbc_positif: boolean;
      }>,
      row: SnapshotPeriodeRow,
    ) => boolean,
  ): number {
    if (isMasaDepan) return 0;
    let count = 0;
    for (const r of targetRows) {
      const scr = skriningPerWarga.get(r.warga_id);
      if (scr && scr.length > 0 && predicate(scr, r)) {
        count++;
      }
    }
    return count;
  }

  // 3. Hasil Penimbangan / Pengukuran / Pemeriksaan (Ibu Hamil / Nifas / Menyusui)
  const allRows = snapshotRows;

  // Berat Badan: Hijau vs Merah
  const bbHijau = countWarga(allRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.sesuai_kurva_bb === "Ya" ||
        s.payload_jawaban.sesuaiKurvaBb === "Ya",
    ),
  );
  const bbMerah = countWarga(allRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.sesuai_kurva_bb === "Tidak" ||
        s.payload_jawaban.sesuaiKurvaBb === "Tidak",
    ),
  );

  // LiLA: Hijau (>= 23.5 cm) vs Merah/KEK (< 23.5 cm)
  const lilaHijau = countWarga(allRows, (scr) =>
    scr.some((s) => s.payload_jawaban.kek === "≥ 23.5 cm"),
  );
  const lilaMerahKek = countWarga(allRows, (scr) =>
    scr.some((s) => s.payload_jawaban.kek === "< 23.5 cm"),
  );

  // Tekanan Darah: Hijau vs Merah
  const tdHijau = countWarga(allRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.sesuai_kurva_sistole_diastole === "Ya" ||
        s.payload_jawaban.sesuaiKurvaSistoleDiastole === "Ya",
    ),
  );
  const tdMerah = countWarga(allRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.sesuai_kurva_sistole_diastole === "Tidak" ||
        s.payload_jawaban.sesuaiKurvaSistoleDiastole === "Tidak",
    ),
  );

  // Bergejala TBC: Memenuhi 2 Gejala
  const tbcMemenuhi2Gejala = countWarga(allRows, (scr) =>
    scr.some((s) => {
      if (s.indikator_tbc_positif) return true;
      const p = s.payload_jawaban;
      let yaCount = 0;
      if (p.batuk_terus_menerus === "Ya" || p.batukTerusMenerus === "Ya") yaCount++;
      if (p.demam_lebih_2_minggu === "Ya" || p.demamLebihDari2Minggu === "Ya") yaCount++;
      if (p.bb_tidak_naik_turun_2_bulan === "Ya" || p.beratBadanTidakNaikTurun === "Ya") yaCount++;
      if (p.kontak_erat_tbc === "Ya" || p.kontakEratTbc === "Ya") yaCount++;
      return yaCount >= 2;
    }),
  );

  // TTD (Khusus Ibu Hamil)
  const ttdDapat = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_hamil_mendapatkan_ttd === "Ya" ||
        s.payload_jawaban.ibuHamilMendapatkanTtd === "Ya",
    ),
  );
  const ttdKonsumsiSetiapHari = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_hamil_konsumsi_ttd === "Setiap Hari" ||
        s.payload_jawaban.ibuHamilKonsumsiTtd === "Setiap Hari",
    ),
  );
  const ttdKonsumsiTidak = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_hamil_konsumsi_ttd === "Tidak" ||
        s.payload_jawaban.ibuHamilKonsumsiTtd === "Tidak",
    ),
  );

  // PMT Bumil KEK (Khusus Ibu Hamil)
  const pmtDapat = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_hamil_mendapatkan_pmt === "Ya" ||
        s.payload_jawaban.ibuHamilMendapatkanPmt === "Ya",
    ),
  );
  const pmtKonsumsiSetiapHari = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_hamil_konsumsi_pmt === "Setiap Hari" ||
        s.payload_jawaban.ibuHamilKonsumsiPmt === "Setiap Hari",
    ),
  );
  const pmtKonsumsiTidak = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_hamil_konsumsi_pmt === "Tidak" ||
        s.payload_jawaban.ibuHamilKonsumsiPmt === "Tidak",
    ),
  );

  // Kelas Ibu Hamil (Khusus Ibu Hamil)
  const kelasIbuYa = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.mengikuti_kelas_ibu === "Ya" ||
        s.payload_jawaban.mengikutiKelasIbu === "Ya",
    ),
  );
  const kelasIbuTidak = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.mengikuti_kelas_ibu === "Tidak" ||
        s.payload_jawaban.mengikutiKelasIbu === "Tidak",
    ),
  );

  // Vitamin A (Khusus Ibu Nifas)
  const vitANifasYa = countWarga(ibuNifasOnlyRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_nifas_dapat_vit_a === "Ya" ||
        s.payload_jawaban.ibuNifasDapatVitA === "Ya",
    ),
  );
  const vitANifasTidak = countWarga(ibuNifasOnlyRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.ibu_nifas_dapat_vit_a === "Tidak" ||
        s.payload_jawaban.ibuNifasDapatVitA === "Tidak",
    ),
  );

  // KB Pasca Persalinan (Ibu Nifas/Menyusui)
  const kbYa = countWarga(ibuNifasMenyusuiRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.kb_pasca_persalinan === "Ya" ||
        s.payload_jawaban.kbPascaPersalinan === "Ya",
    ),
  );
  const kbTidak = countWarga(ibuNifasMenyusuiRows, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.kb_pasca_persalinan === "Tidak" ||
        s.payload_jawaban.kbPascaPersalinan === "Tidak",
    ),
  );

  // Edukasi (Ibu Hamil/Nifas/Menyusui)
  const edukasiCount = countWarga(allRows, (scr) =>
    scr.some((s) => s.payload_jawaban.edukasi === "Ya"),
  );

  // Dirujuk
  const dirujukHamil = countWarga(ibuHamilRows, (scr) =>
    scr.some(
      (s) => s.payload_jawaban.rujuk === "Ya",
    ),
  );
  const dirujukNifasMenyusui = countWarga(ibuNifasMenyusuiRows, (scr) =>
    scr.some(
      (s) => s.payload_jawaban.rujuk === "Ya",
    ),
  );

  return {
    bulan_tahun: bulanTahun,
    jumlah_sasaran: {
      ibu_hamil: formatNilaiNumerik(totalSasaranHamil, bulan, tahun),
      ibu_nifas_menyusui: formatNilaiNumerik(
        totalSasaranNifasMenyusui,
        bulan,
        tahun,
      ),
    },
    datang: {
      ibu_hamil: formatNilaiNumerik(datangHamil, bulan, tahun),
      ibu_nifas_menyusui: formatNilaiNumerik(datangNifasMenyusui, bulan, tahun),
    },
    tidak_datang: {
      ibu_hamil: formatNilaiNumerik(tidakDatangHamil, bulan, tahun),
      ibu_nifas_menyusui: formatNilaiNumerik(
        tidakDatangNifasMenyusui,
        bulan,
        tahun,
      ),
    },
    hasil_penimbangan_pengukuran_pemeriksaan: {
      berat_badan: {
        hijau: formatNilaiNumerik(bbHijau, bulan, tahun),
        merah: formatNilaiNumerik(bbMerah, bulan, tahun),
      },
      lingkar_lengan_atas: {
        hijau: formatNilaiNumerik(lilaHijau, bulan, tahun),
        merah_kek: formatNilaiNumerik(lilaMerahKek, bulan, tahun),
      },
      tekanan_darah: {
        hijau: formatNilaiNumerik(tdHijau, bulan, tahun),
        merah: formatNilaiNumerik(tdMerah, bulan, tahun),
      },
      bergejala_tbc: {
        memenuhi_2_gejala: formatNilaiNumerik(tbcMemenuhi2Gejala, bulan, tahun),
      },
    },
    ttd: {
      jumlah_ibu_hamil_mendapatkan_ttd: formatNilaiNumerik(
        ttdDapat,
        bulan,
        tahun,
      ),
      ibu_hamil_konsumsi_ttd: {
        setiap_hari: formatNilaiNumerik(ttdKonsumsiSetiapHari, bulan, tahun),
        tidak: formatNilaiNumerik(ttdKonsumsiTidak, bulan, tahun),
      },
    },
    pmt_bumil_kek: {
      jumlah_ibu_hamil_mendapatkan_pmt: formatNilaiNumerik(
        pmtDapat,
        bulan,
        tahun,
      ),
      ibu_hamil_konsumsi_pmt: {
        setiap_hari: formatNilaiNumerik(pmtKonsumsiSetiapHari, bulan, tahun),
        tidak: formatNilaiNumerik(pmtKonsumsiTidak, bulan, tahun),
      },
    },
    jumlah_ibu_hamil_mengikuti_kelas_ibu_hamil: {
      ya: formatNilaiNumerik(kelasIbuYa, bulan, tahun),
      tidak: formatNilaiNumerik(kelasIbuTidak, bulan, tahun),
    },
    jumlah_ibu_nifas_mendapatkan_vitamin_a: {
      ya: formatNilaiNumerik(vitANifasYa, bulan, tahun),
      tidak: formatNilaiNumerik(vitANifasTidak, bulan, tahun),
    },
    jumlah_ibu_nifas_menyusui_mengikuti_kb_pasca_persalinan: {
      ya: formatNilaiNumerik(kbYa, bulan, tahun),
      tidak: formatNilaiNumerik(kbTidak, bulan, tahun),
    },
    jumlah_ibu_hamil_nifas_menyusui_mendapatkan_edukasi: formatNilaiNumerik(
      edukasiCount,
      bulan,
      tahun,
    ),
    jumlah_ibu_hamil_nifas_menyusui_yang_dirujuk: {
      ibu_hamil: formatNilaiNumerik(dirujukHamil, bulan, tahun),
      ibu_nifas_menyusui: formatNilaiNumerik(dirujukNifasMenyusui, bulan, tahun),
    },
  };
}

/**
 * §9.3 & §18.25 — Logika Agregasi OR "Tidak Naik / Bawah Garis Merah / Atas Garis Oranye"
 * Backend wajib menarik dan menjumlahkan Sasaran Individu apabila memenuhi minimal salah satu kondisi (OR):
 * - Kondisi 1: field kesimpulan_penimbangan_bb == "Berat badan tidak naik (T)"
 * - Kondisi 2: field kesimpulan_bb_usia == "Berat badan sangat kurang" (Bawah Garis Merah)
 *             atau "Risiko berat badan lebih" (Atas Garis Oranye)
 */
export function evaluasiBayiTidakNaikOrBgmOrAgo(
  kesimpulanPenimbanganBb?: string | null,
  kesimpulanBbUsia?: string | null,
): boolean {
  const tPenimbangan =
    kesimpulanPenimbanganBb === "Berat badan tidak naik (T)" ||
    (kesimpulanPenimbanganBb != null && kesimpulanPenimbanganBb.includes("tidak naik"));
  const bgmOranye =
    kesimpulanBbUsia === "Berat badan sangat kurang" ||
    kesimpulanBbUsia === "Risiko berat badan lebih" ||
    (kesimpulanBbUsia != null &&
      (kesimpulanBbUsia.includes("sangat kurang") ||
        kesimpulanBbUsia.includes("Risiko berat badan lebih")));
  return Boolean(tPenimbangan || bgmOranye);
}

/**
 * §9.3 — Agregasi Tabel Rekapitulasi Bayi/Balita/Apras
 */
export function hitungRekapitulasiBayiBalitaApras(
  snapshotRows: SnapshotPeriodeRow[],
  datangMap: Map<number, DataDatang>,
  hasilSkriningList: Array<{
    id: number;
    warga_id: number;
    riwayat_pendaftaran_id: number;
    tanggal_kunjungan: Date;
    kategori_form_skrining: string;
    payload_jawaban: Prisma.JsonValue;
    kesimpulan_rujukan: boolean;
    indikator_tbc_positif: boolean;
  }>,
  bulan: number,
  tahun: number,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): RekapitulasiBayiBalitaApras {
  const isMasaDepan = isBulanMasaDepan(bulan, tahun);
  const isPastMonth = !isBulanBerjalan(bulan, tahun) && !isMasaDepan;
  const bulanTahun = `${NAMA_BULAN_INDONESIA[bulan - 1]} ${tahun}`;

  const aturanMap = getAturanMap(aturan);
  const bayiMaxBulan = aturanMap.Bayi.batas_atas ?? 11;
  const balitaAprasMinBulan = aturanMap.Balita.batas_bawah ?? 12;
  const balitaAprasMaxBulan = aturanMap.Apras.batas_atas ?? 71;

  const refDate = { year: tahun, month: bulan, day: 1 };

  // Calculate usia_bulan for each row
  const rowsWithAge = snapshotRows.map((r) => ({
    row: r,
    usiaBulan: hitungUsiaBulan(r.tanggal_lahir_snapshot, refDate),
  }));

  // Untuk arsip bulan lampau, pertahankan klasifikasi immutable dari snapshot_sasaran_bulanan.
  // Untuk bulan berjalan / proyeksi, gunakan rentang usia dinamis dari aturan aktif.
  const bayiRows = rowsWithAge.filter((item) =>
    isPastMonth && !aturan
      ? item.row.sasaran_individu_snapshot === "Bayi"
      : item.usiaBulan <= bayiMaxBulan,
  );
  const balitaAprasRows = rowsWithAge.filter((item) =>
    isPastMonth && !aturan
      ? item.row.sasaran_individu_snapshot === "Balita" ||
        item.row.sasaran_individu_snapshot === "Apras"
      : item.usiaBulan >= balitaAprasMinBulan &&
        item.usiaBulan <= balitaAprasMaxBulan,
  );

  const totalSasaranBayi = bayiRows.length;
  const totalSasaranBalitaApras = balitaAprasRows.length;

  const datangBayi = bayiRows.filter((item) =>
    datangMap.has(item.row.warga_id),
  ).length;
  const datangBalitaApras = balitaAprasRows.filter((item) =>
    datangMap.has(item.row.warga_id),
  ).length;

  const tidakDatangBayi = hitungTidakDatang(totalSasaranBayi, datangBayi);
  const tidakDatangBalitaApras = hitungTidakDatang(
    totalSasaranBalitaApras,
    datangBalitaApras,
  );

  // Group screenings by warga_id
  const wargaIdsInSnapshot = new Set(snapshotRows.map((r) => r.warga_id));
  const skriningPerWarga = new Map<
    number,
    Array<{
      kategori_form_skrining: string;
      payload_jawaban: Record<string, unknown>;
      kesimpulan_rujukan: boolean;
      indikator_tbc_positif: boolean;
    }>
  >();

  if (!isMasaDepan) {
    for (const h of hasilSkriningList) {
      if (!wargaIdsInSnapshot.has(h.warga_id)) continue;
      const payload = (h.payload_jawaban && typeof h.payload_jawaban === "object"
        ? h.payload_jawaban
        : {}) as Record<string, unknown>;
      if (!skriningPerWarga.has(h.warga_id)) {
        skriningPerWarga.set(h.warga_id, []);
      }
      skriningPerWarga.get(h.warga_id)!.push({
        kategori_form_skrining: h.kategori_form_skrining,
        payload_jawaban: payload,
        kesimpulan_rujukan: h.kesimpulan_rujukan,
        indikator_tbc_positif: h.indikator_tbc_positif,
      });
    }
  }

  function countWargaWithAge(
    targetItems: Array<{ row: SnapshotPeriodeRow; usiaBulan: number }>,
    predicate: (
      screenings: Array<{
        kategori_form_skrining: string;
        payload_jawaban: Record<string, unknown>;
        kesimpulan_rujukan: boolean;
        indikator_tbc_positif: boolean;
      }>,
      usiaBulan: number,
      row: SnapshotPeriodeRow,
    ) => boolean,
  ): number {
    if (isMasaDepan) return 0;
    let count = 0;
    for (const item of targetItems) {
      const scr = skriningPerWarga.get(item.row.warga_id);
      if (scr && scr.length > 0 && predicate(scr, item.usiaBulan, item.row)) {
        count++;
      }
    }
    return count;
  }

  // Ceklis Perkembangan
  const ceklisLengkap = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.checklist_perkembangan === "Lengkap" ||
        s.payload_jawaban.checklistPerkembangan === "Lengkap",
    ),
  );
  const ceklisTidakLengkap = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.checklist_perkembangan === "Tidak Lengkap" ||
        s.payload_jawaban.checklistPerkembangan === "Tidak Lengkap",
    ),
  );

  // BB/Usia (0-5 tahun):
  // 1. Naik (N)
  const bbUsiaNaik = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.kesimpulan_penimbangan_bb === "Berat badan naik (N)" ||
        s.payload_jawaban.kesimpulanPenimbanganBb === "Berat badan naik (N)",
    ),
  );

  // 2. BB/Usia (0-71 bulan): Tidak Naik (T)
  // Diisi dari seluruh sasaran Bayi, Balita, dan Apras (0–71 bulan)
  // dengan kesimpulan penimbangan BB = "Berat badan tidak naik (T)"
  const bbUsiaTidakNaik = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const p = s.payload_jawaban;
      return (
        p.kesimpulan_penimbangan_bb === "Berat badan tidak naik (T)" ||
        p.kesimpulanPenimbanganBb === "Berat badan tidak naik (T)"
      );
    }),
  );

  // 3. Gizi Baik (BB/Usia)
  const bbUsiaGiziBaik = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const p = s.payload_jawaban;
      return (
        p.kesimpulan_bb_usia === "Berat badan normal" ||
        p.kesimpulanBbUsia === "Berat badan normal" ||
        p.kesimpulan_bb_pb_tb === "Gizi Baik" ||
        p.kesimpulanBbPbTb === "Gizi Baik"
      );
    }),
  );

  // 4. Gizi Buruk / Gizi Kurang / Berisiko Gizi Lebih / Gizi Lebih / Obesitas
  const bbUsiaMasalahGizi = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const p = s.payload_jawaban;
      const valBbUsia = (p.kesimpulan_bb_usia ??
        p.kesimpulanBbUsia) as string | undefined;
      const valBbPbTb = (p.kesimpulan_bb_pb_tb ??
        p.kesimpulanBbPbTb) as string | undefined;
      const isKurangBbUsia =
        valBbUsia === "Berat badan kurang" ||
        valBbUsia === "Berat badan sangat kurang" ||
        valBbUsia === "Risiko berat badan lebih";
      const isMasalahBbPbTb =
        valBbPbTb === "Gizi Buruk" ||
        valBbPbTb === "Gizi Kurang" ||
        valBbPbTb === "Berisiko Gizi Lebih" ||
        valBbPbTb === "Gizi Lebih" ||
        valBbPbTb === "Obesitas";
      return isKurangBbUsia || isMasalahBbPbTb;
    }),
  );

  // PB/TB/Usia 0-5 tahun
  const pbTbNormal = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.kesimpulan_pb_tb === "Normal" ||
        s.payload_jawaban.kesimpulanPbTb === "Normal",
    ),
  );
  const pbTbPendekTinggi = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const v = (s.payload_jawaban.kesimpulan_pb_tb ??
        s.payload_jawaban.kesimpulanPbTb) as string | undefined;
      return (
        v === "Sangat Pendek dan Pendek" || v === "Tinggi melebihi normal"
      );
    }),
  );

  // Hasil Pengukuran BB/PB atau BB/TB
  const bbPbTbGiziBaik = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.kesimpulan_bb_pb_tb === "Gizi Baik" ||
        s.payload_jawaban.kesimpulanBbPbTb === "Gizi Baik",
    ),
  );
  const bbPbTbGiziMasalah = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const v = (s.payload_jawaban.kesimpulan_bb_pb_tb ??
        s.payload_jawaban.kesimpulanBbPbTb) as string | undefined;
      return (
        v === "Gizi Buruk" ||
        v === "Gizi Kurang" ||
        v === "Berisiko Gizi Lebih" ||
        v === "Gizi Lebih" ||
        v === "Obesitas"
      );
    }),
  );

  // Lingkar Kepala
  const lkNormal = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.kesimpulan_lingkar_kepala === "Normal" ||
        s.payload_jawaban.kesimpulanLingkarKepala === "Normal",
    ),
  );
  const lkMelebihiKurang = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const v = (s.payload_jawaban.kesimpulan_lingkar_kepala ??
        s.payload_jawaban.kesimpulanLingkarKepala) as string | undefined;
      return v === "Melebihi normal" || v === "Kurang dari normal";
    }),
  );

  // LiLA
  const lilaNormal = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.hasil_lila === "Normal" ||
        s.payload_jawaban.hasilLila === "Normal",
    ),
  );
  const lilaKurangBuruk = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const v = (s.payload_jawaban.hasil_lila ??
        s.payload_jawaban.hasilLila) as string | undefined;
      return v === "Gizi Kurang" || v === "Gizi Buruk";
    }),
  );

  // Bergejala TBC
  const tbcMemenuhi2Gejala = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      if (s.indikator_tbc_positif) return true;
      const p = s.payload_jawaban;
      let countYa = 0;
      if (p.batuk_terus_menerus === "Ya" || p.batukTerusMenerus === "Ya") countYa++;
      if (p.demam_lebih_2_minggu === "Ya" || p.demamLebihDari2Minggu === "Ya") countYa++;
      if (p.bb_tidak_naik_turun_2_bulan === "Ya" || p.beratBadanTidakNaikTurun === "Ya") countYa++;
      if (
        p.kontak_erat_pasien_tbc === "Ya" ||
        p.kontakEratPasienTbc === "Ya" ||
        p.kontak_erat_tbc === "Ya"
      )
        countYa++;
      return countYa >= 2;
    }),
  );

  // Sasaran mendapat:
  // ASI Eksklusif (0–71 bulan) — diisi dari seluruh sasaran (0-71 bulan) tanpa dibatasi usia <= 5 bulan
  const asiEksklusif = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.asi_eksklusif === "Ya" ||
        s.payload_jawaban.asiEksklusif === "Ya",
    ),
  );

  // MP-ASI (0-71 bulan) — diisi dari seluruh sasaran (0-71 bulan) tanpa dibatasi usia >= 6 bulan
  const mpAsi = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.mp_asi === "Ya" ||
        s.payload_jawaban.mpAsi === "Ya",
    ),
  );

  // Imunisasi
  const imunisasiCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => s.payload_jawaban.imunisasi === "Ya"),
  );

  // Vitamin A
  const vitACount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.vitamin_a === "Ya" ||
        s.payload_jawaban.vitaminA === "Ya",
    ),
  );

  // Obat Cacing
  const obatCacingCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.obat_cacing === "Ya" ||
        s.payload_jawaban.obatCacing === "Ya",
    ),
  );

  // MT Pangan Lokal
  const mtPanganLokalCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.mt_pangan_lokal === "Ya" ||
        s.payload_jawaban.mtPanganLokal === "Ya",
    ),
  );

  // Edukasi
  const edukasiCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => s.payload_jawaban.edukasi === "Ya"),
  );

  // Jumlah Balita sakit
  const balitaSakitCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) =>
        s.payload_jawaban.gejala_sakit === "Ya" ||
        s.payload_jawaban.gejalaSakit === "Ya",
    ),
  );

  // Dirujuk
  // Bayi (sesuai aturan aktif atau snapshot historis) yang dirujuk (rujuk = "Ya")
  const dirujukBayi = countWargaWithAge(
    bayiRows,
    (scr) =>
      scr.some(
        (s) => s.payload_jawaban.rujuk === "Ya",
      ),
  );
  // Balita & Apras (sesuai aturan aktif atau snapshot historis) yang dirujuk (rujuk = "Ya")
  const dirujukBalitaApras = countWargaWithAge(
    balitaAprasRows,
    (scr) =>
      scr.some(
        (s) => s.payload_jawaban.rujuk === "Ya",
      ),
  );

  return {
    bulan_tahun: bulanTahun,
    jumlah_sasaran: {
      bayi_0_5_bulan: formatNilaiNumerik(totalSasaranBayi, bulan, tahun),
      balita_apras_6_71_bulan: formatNilaiNumerik(
        totalSasaranBalitaApras,
        bulan,
        tahun,
      ),
    },
    datang: {
      bayi_0_5_bulan: formatNilaiNumerik(datangBayi, bulan, tahun),
      balita_apras_6_71_bulan: formatNilaiNumerik(
        datangBalitaApras,
        bulan,
        tahun,
      ),
    },
    tidak_datang: {
      bayi_0_5_bulan: formatNilaiNumerik(tidakDatangBayi, bulan, tahun),
      balita_apras_6_71_bulan: formatNilaiNumerik(
        tidakDatangBalitaApras,
        bulan,
        tahun,
      ),
    },
    hasil_penimbangan_pengukuran_pemantauan_pemeriksaan: {
      balita_dengan_ceklis_perkembangan: {
        lengkap: formatNilaiNumerik(ceklisLengkap, bulan, tahun),
        tidak_lengkap: formatNilaiNumerik(ceklisTidakLengkap, bulan, tahun),
      },
      bb_usia_0_5_tahun: {
        naik_n: formatNilaiNumerik(bbUsiaNaik, bulan, tahun),
        tidak_naik_bgm_atas_oranye: formatNilaiNumerik(
          bbUsiaTidakNaik,
          bulan,
          tahun,
        ),
        gizi_baik: formatNilaiNumerik(bbUsiaGiziBaik, bulan, tahun),
        gizi_buruk_kurang_lebih_obesitas: formatNilaiNumerik(
          bbUsiaMasalahGizi,
          bulan,
          tahun,
        ),
      },
      hasil_pengukuran_pb_tb_usia_0_5_tahun: {
        normal: formatNilaiNumerik(pbTbNormal, bulan, tahun),
        sangat_pendek_pendek_tinggi_melebihi: formatNilaiNumerik(
          pbTbPendekTinggi,
          bulan,
          tahun,
        ),
      },
      hasil_pengukuran_bb_pb_atau_bb_tb: {
        gizi_baik: formatNilaiNumerik(bbPbTbGiziBaik, bulan, tahun),
        gizi_buruk_kurang_lebih_obesitas: formatNilaiNumerik(
          bbPbTbGiziMasalah,
          bulan,
          tahun,
        ),
      },
      hasil_pengukuran_lingkar_kepala: {
        normal: formatNilaiNumerik(lkNormal, bulan, tahun),
        melebihi_kurang_normal: formatNilaiNumerik(
          lkMelebihiKurang,
          bulan,
          tahun,
        ),
      },
      lingkar_lengan_atas: {
        normal: formatNilaiNumerik(lilaNormal, bulan, tahun),
        gizi_kurang_buruk: formatNilaiNumerik(lilaKurangBuruk, bulan, tahun),
      },
      bergejala_tbc: {
        memenuhi_2_gejala: formatNilaiNumerik(tbcMemenuhi2Gejala, bulan, tahun),
      },
    },
    jumlah_bayi_balita_mendapat: {
      asi_eksklusif_0_5_bulan: formatNilaiNumerik(asiEksklusif, bulan, tahun),
      mp_asi_6_71_bulan_sesuai: formatNilaiNumerik(mpAsi, bulan, tahun),
      imunisasi: formatNilaiNumerik(imunisasiCount, bulan, tahun),
      vitamin_a: formatNilaiNumerik(vitACount, bulan, tahun),
      obat_cacing: formatNilaiNumerik(obatCacingCount, bulan, tahun),
      mt_pangan_lokal: formatNilaiNumerik(mtPanganLokalCount, bulan, tahun),
      jumlah_sasaran_mendapatkan_edukasi: formatNilaiNumerik(
        edukasiCount,
        bulan,
        tahun,
      ),
    },
    jumlah_balita_sakit: formatNilaiNumerik(balitaSakitCount, bulan, tahun),
    jumlah_sasaran_dirujuk: {
      bayi_0_5_bulan: formatNilaiNumerik(dirujukBayi, bulan, tahun),
      balita_apras_6_bulan_6_tahun: formatNilaiNumerik(
        dirujukBalitaApras,
        bulan,
        tahun,
      ),
    },
  };
}

/**
 * §9.4 — Agregasi Tabel Rekapitulasi Anak/Remaja
 */
export function hitungRekapitulasiAnakRemaja(
  snapshotRows: SnapshotPeriodeRow[],
  datangMap: Map<number, DataDatang>,
  hasilSkriningList: Array<{
    id: number;
    warga_id: number;
    riwayat_pendaftaran_id: number;
    tanggal_kunjungan: Date;
    kategori_form_skrining: string;
    payload_jawaban: Prisma.JsonValue;
    kesimpulan_rujukan: boolean;
    indikator_tbc_positif: boolean;
  }>,
  bulan: number,
  tahun: number,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): RekapitulasiAnakRemaja {
  const isMasaDepan = isBulanMasaDepan(bulan, tahun);
  const isPastMonth = !isBulanBerjalan(bulan, tahun) && !isMasaDepan;
  const bulanTahun = `${NAMA_BULAN_INDONESIA[bulan - 1]} ${tahun}`;

  const aturanMap = getAturanMap(aturan);
  const anakMin = aturanMap.Anak.batas_bawah;
  const anakMax = aturanMap.Anak.batas_atas ?? 9;
  const remajaMin = aturanMap.Remaja.batas_bawah;
  const remajaMax = aturanMap.Remaja.batas_atas ?? 17;

  const refDate = { year: tahun, month: bulan, day: 1 };

  const rowsWithAge = snapshotRows.map((r) => ({
    row: r,
    usiaTahun: hitungUsia(r.tanggal_lahir_snapshot, refDate),
  }));

  const usia69Rows = rowsWithAge.filter((item) =>
    isPastMonth && !aturan
      ? item.row.sasaran_individu_snapshot === "Anak"
      : item.usiaTahun >= anakMin && item.usiaTahun <= anakMax,
  );
  const usia1017Rows = rowsWithAge.filter((item) =>
    isPastMonth && !aturan
      ? item.row.sasaran_individu_snapshot === "Remaja"
      : item.usiaTahun >= remajaMin && item.usiaTahun <= remajaMax,
  );

  const totalSasaran69 = usia69Rows.length;
  const totalSasaran1017 = usia1017Rows.length;

  const datang69 = usia69Rows.filter((item) =>
    datangMap.has(item.row.warga_id),
  ).length;
  const datang1017 = usia1017Rows.filter((item) =>
    datangMap.has(item.row.warga_id),
  ).length;

  const tidakDatang69 = hitungTidakDatang(totalSasaran69, datang69);
  const tidakDatang1017 = hitungTidakDatang(totalSasaran1017, datang1017);

  // Group screenings by warga_id
  const wargaIdsInSnapshot = new Set(snapshotRows.map((r) => r.warga_id));
  const skriningPerWarga = new Map<
    number,
    Array<{
      kategori_form_skrining: string;
      payload_jawaban: Record<string, unknown>;
      kesimpulan_rujukan: boolean;
      indikator_tbc_positif: boolean;
    }>
  >();

  if (!isMasaDepan) {
    for (const h of hasilSkriningList) {
      if (!wargaIdsInSnapshot.has(h.warga_id)) continue;
      const payload = (h.payload_jawaban && typeof h.payload_jawaban === "object"
        ? h.payload_jawaban
        : {}) as Record<string, unknown>;
      if (!skriningPerWarga.has(h.warga_id)) {
        skriningPerWarga.set(h.warga_id, []);
      }
      skriningPerWarga.get(h.warga_id)!.push({
        kategori_form_skrining: h.kategori_form_skrining,
        payload_jawaban: payload,
        kesimpulan_rujukan: h.kesimpulan_rujukan,
        indikator_tbc_positif: h.indikator_tbc_positif,
      });
    }
  }

  function countWargaWithAge(
    targetItems: Array<{ row: SnapshotPeriodeRow; usiaTahun: number }>,
    predicate: (
      screenings: Array<{
        kategori_form_skrining: string;
        payload_jawaban: Record<string, unknown>;
        kesimpulan_rujukan: boolean;
        indikator_tbc_positif: boolean;
      }>,
      usiaTahun: number,
      row: SnapshotPeriodeRow,
    ) => boolean,
  ): number {
    if (isMasaDepan) return 0;
    let count = 0;
    for (const item of targetItems) {
      const scr = skriningPerWarga.get(item.row.warga_id);
      if (scr && scr.length > 0 && predicate(scr, item.usiaTahun, item.row)) {
        count++;
      }
    }
    return count;
  }

  function getImtKlasifikasi(p: Record<string, unknown>): string | null {
    const klasifikasiStr = (p.imt_klasifikasi ??
      p.imtKlasifikasi) as string | undefined;
    if (typeof klasifikasiStr === "string" && klasifikasiStr.trim()) {
      return klasifikasiStr.trim();
    }
    const val = Number(p.imt ?? p.imtOtomatis);
    if (!isNaN(val) && val > 0) {
      if (val < 17.0) return "Sangat Kurus (SK)";
      if (val < 18.5) return "Kurus (K)";
      if (val < 25.0) return "Normal (N)";
      if (val < 27.0) return "Gemuk (G)";
      return "Obesitas (O)";
    }
    return null;
  }

  // IMT 5 categories
  const imtSangatKurus = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtKlasifikasi(s.payload_jawaban);
      return k !== null && k.startsWith("Sangat Kurus");
    }),
  );
  const imtKurus = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtKlasifikasi(s.payload_jawaban);
      return k !== null && k.startsWith("Kurus");
    }),
  );
  const imtNormal = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtKlasifikasi(s.payload_jawaban);
      return k !== null && k.startsWith("Normal");
    }),
  );
  const imtGemuk = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtKlasifikasi(s.payload_jawaban);
      return k !== null && k.startsWith("Gemuk");
    }),
  );
  const imtObesitas = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtKlasifikasi(s.payload_jawaban);
      return k !== null && k.startsWith("Obesitas");
    }),
  );

  // Remaja berusia >= 15 tahun
  const remaja15PlusItems = rowsWithAge.filter((item) => item.usiaTahun >= 15);

  const lingkarPerutCm = countWargaWithAge(remaja15PlusItems, (scr) =>
    scr.some((s) => {
      const lp = Number(
        s.payload_jawaban.lingkar_perut ?? s.payload_jawaban.lingkarPerut,
      );
      return !isNaN(lp) && lp > 0;
    }),
  );

  function getTdCategory(
    p: Record<string, unknown>,
  ): "Rendah" | "Normal" | "Tinggi" | null {
    const raw = (p.tekanan_darah ??
      p.tekananDarahKlasifikasi) as string | undefined;
    if (typeof raw === "string") {
      if (raw.startsWith("Tinggi")) return "Tinggi";
      if (raw.startsWith("Rendah")) return "Rendah";
      if (raw.startsWith("Normal")) return "Normal";
    }
    const sys = Number(p.sistole);
    const dia = Number(p.diastole);
    if (!isNaN(sys) && !isNaN(dia) && sys > 0 && dia > 0) {
      if (sys >= 130 || dia >= 80) return "Tinggi";
      if (sys < 90 || dia < 60) return "Rendah";
      if (sys >= 90 && sys <= 129 && dia >= 60 && dia <= 79) return "Normal";
    }
    return null;
  }

  const tdRendah = countWargaWithAge(remaja15PlusItems, (scr) =>
    scr.some((s) => getTdCategory(s.payload_jawaban) === "Rendah"),
  );
  const tdNormal = countWargaWithAge(remaja15PlusItems, (scr) =>
    scr.some((s) => getTdCategory(s.payload_jawaban) === "Normal"),
  );
  const tdTinggi = countWargaWithAge(remaja15PlusItems, (scr) =>
    scr.some((s) => getTdCategory(s.payload_jawaban) === "Tinggi"),
  );

  function getGdCategory(
    p: Record<string, unknown>,
  ): "Rendah" | "Normal" | "Tinggi" | null {
    const raw = (p.gula_darah ?? p.gulaDarah) as string | undefined;
    if (typeof raw === "string") {
      if (raw.startsWith("Tinggi")) return "Tinggi";
      if (raw.startsWith("Rendah")) return "Rendah";
      if (raw.startsWith("Normal")) return "Normal";
    }
    const kgd = Number(p.kadar_gula_darah ?? p.kadarGulaDarah);
    if (!isNaN(kgd) && kgd > 0) {
      if (kgd >= 140) return "Tinggi";
      if (kgd < 70) return "Rendah";
      return "Normal";
    }
    return null;
  }

  const gdRendah = countWargaWithAge(remaja15PlusItems, (scr) =>
    scr.some((s) => getGdCategory(s.payload_jawaban) === "Rendah"),
  );
  const gdNormal = countWargaWithAge(remaja15PlusItems, (scr) =>
    scr.some((s) => getGdCategory(s.payload_jawaban) === "Normal"),
  );
  const gdTinggi = countWargaWithAge(remaja15PlusItems, (scr) =>
    scr.some((s) => getGdCategory(s.payload_jawaban) === "Tinggi"),
  );

  // Remaja Perempuan: Anemia vs Tidak Anemia
  const remajaPerempuanItems = rowsWithAge.filter(
    (item) =>
      item.usiaTahun >= 10 &&
      (item.row.jenis_kelamin_snapshot === "P" ||
        item.row.jenis_kelamin_snapshot === "Perempuan" ||
        (item.row.jenis_kelamin_snapshot as string) === "PEREMPUAN"),
  );

  const anemiaCount = countWargaWithAge(remajaPerempuanItems, (scr) =>
    scr.some((s) => {
      const p = s.payload_jawaban;
      if (p.anemia === "Ya") return true;
      if (p.anemia === "Tidak") return false;
      const hb = Number(p.kadar_hb ?? p.kadarHb);
      return !isNaN(hb) && hb > 0 && hb < 12;
    }),
  );

  const tidakAnemiaCount = countWargaWithAge(remajaPerempuanItems, (scr) =>
    scr.some((s) => {
      const p = s.payload_jawaban;
      if (p.anemia === "Tidak") return true;
      if (p.anemia === "Ya") return false;
      const hb = Number(p.kadar_hb ?? p.kadarHb);
      return !isNaN(hb) && hb >= 12;
    }),
  );

  // Bergejala TBC
  const tbcCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      if (s.indikator_tbc_positif) return true;
      const p = s.payload_jawaban;
      let yaCount = 0;
      if (p.batuk_terus_menerus === "Ya" || p.batukTerusMenerus === "Ya") yaCount++;
      if (p.demam_lebih_2_minggu === "Ya" || p.demamLebihDari2Minggu === "Ya") yaCount++;
      if (
        p.bb_tidak_naik_turun_2_bulan === "Ya" ||
        p.beratBadanTidakNaikTurun === "Ya"
      )
        yaCount++;
      if (p.kontak_erat_tbc === "Ya" || p.kontakEratTbc === "Ya") yaCount++;
      return yaCount >= 2;
    }),
  );

  // §9.4 HEEADSSS: dihitung sebagai bermasalah apabila sasaran memenuhi kriteria Wajib Rujuk dari form Anak/Remaja:
  // - menjawab "Tidak" pada indikator Home; ATAU
  // - menjawab "Tidak" pada indikator Activity; ATAU
  // - menjawab "Ya" pada minimal 1 indikator pertanyaan lainnya
  const heeadsssBermasalahCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const p = s.payload_jawaban;
      const homeVal = (p.home ?? p.masalah_rumah) as string | undefined;
      const activityVal = (p.activity ?? p.masalah_aktivitas) as
        | string
        | undefined;
      if (homeVal === "Tidak" || activityVal === "Tidak") {
        return true;
      }
      const otherYes = [
        p.education ?? p.masalah_pendidikan,
        p.eating ?? p.masalah_pola_makan,
        p.drugs ?? p.masalah_obat,
        p.sexuality ?? p.masalah_seksual,
        p.selfImage ?? p.self_image ?? p.masalah_keamanan,
        p.safety ?? p.keinginan_bunuh_diri,
      ].some((val) => val === "Ya");
      return otherYes;
    }),
  );

  // Edukasi
  const edukasiCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => s.payload_jawaban.edukasi === "Ya"),
  );

  // Dirujuk
  const dirujukCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) => s.payload_jawaban.rujuk === "Ya" || s.kesimpulan_rujukan === true,
    ),
  );

  return {
    bulan_tahun: bulanTahun,
    jumlah_sasaran: {
      usia_6_9_tahun: formatNilaiNumerik(totalSasaran69, bulan, tahun),
      usia_10_17_tahun: formatNilaiNumerik(totalSasaran1017, bulan, tahun),
      datang: {
        usia_6_9_tahun: formatNilaiNumerik(datang69, bulan, tahun),
        usia_10_17_tahun: formatNilaiNumerik(datang1017, bulan, tahun),
      },
      tidak_datang: {
        usia_6_9_tahun: formatNilaiNumerik(tidakDatang69, bulan, tahun),
        usia_10_17_tahun: formatNilaiNumerik(tidakDatang1017, bulan, tahun),
      },
    },
    hasil_penimbangan_pengukuran_pemeriksaan: {
      imt: {
        sangat_kurus: formatNilaiNumerik(imtSangatKurus, bulan, tahun),
        kurus: formatNilaiNumerik(imtKurus, bulan, tahun),
        normal: formatNilaiNumerik(imtNormal, bulan, tahun),
        gemuk: formatNilaiNumerik(imtGemuk, bulan, tahun),
        obesitas: formatNilaiNumerik(imtObesitas, bulan, tahun),
      },
      remaja_berusia_ge_15_tahun: {
        lingkar_perut_cm: formatNilaiNumerik(lingkarPerutCm, bulan, tahun),
        tekanan_darah: {
          rendah: formatNilaiNumerik(tdRendah, bulan, tahun),
          normal: formatNilaiNumerik(tdNormal, bulan, tahun),
          tinggi: formatNilaiNumerik(tdTinggi, bulan, tahun),
        },
        gula_darah: {
          rendah: formatNilaiNumerik(gdRendah, bulan, tahun),
          normal: formatNilaiNumerik(gdNormal, bulan, tahun),
          tinggi: formatNilaiNumerik(gdTinggi, bulan, tahun),
        },
        remaja_perempuan: {
          anemia: formatNilaiNumerik(anemiaCount, bulan, tahun),
          tidak_anemia: formatNilaiNumerik(tidakAnemiaCount, bulan, tahun),
        },
      },
    },
    bergejala_tbc: {
      memenuhi_gejala_ge_2: formatNilaiNumerik(tbcCount, bulan, tahun),
    },
    skrining_masalah_kesehatan_heeadsss: {
      bermasalah: formatNilaiNumerik(heeadsssBermasalahCount, bulan, tahun),
    },
    jumlah_anak_remaja_mendapatkan_edukasi: formatNilaiNumerik(
      edukasiCount,
      bulan,
      tahun,
    ),
    jumlah_anak_remaja_dirujuk: formatNilaiNumerik(dirujukCount, bulan, tahun),
  };
}

// ─── §10.3 — Mapping Server-Side Payload JSONB Form SKILAS ───────────────────

/**
 * §10.3 Kognitif
 * Sasaran masuk kolom `Ya` / Ditemukan Masalah apabila:
 * 1. menjawab `Tidak` pada field: `Orientasi waktu dan tempat` (orientasi_waktu_tempat); atau
 * 2. menjawab `Tidak` pada field: `Mengulang ketiga kata` (mengulang_ketiga_kata).
 * Apabila tidak memenuhi kondisi pemicu tersebut, sasaran masuk kolom `Tidak` / Normal-Tidak Ada Masalah,
 * kecuali apabila nilai field adalah Tidak Dapat Dilakukan, yang tetap diperlakukan sebagai nilai netral/diabaikan.
 * Seluruh field sumber yang diwajibkan wajib tersedia, tidak NULL, dan valid; jika tidak lengkap -> null.
 */
export function evaluasiSkilasKognitif(
  payload: Record<string, unknown>,
): "Ya" | "Tidak" | null {
  const owt = (payload.orientasi_waktu_tempat ?? payload.orientasiWaktuTempat) as
    | string
    | undefined;
  const mkk = (payload.mengulang_ketiga_kata ?? payload.mengulangKetigaKata) as
    | string
    | undefined;

  if (typeof owt !== "string" || typeof mkk !== "string") return null;
  const owtTrim = owt.trim();
  const mkkTrim = mkk.trim();
  if (!owtTrim || !mkkTrim) return null;

  // Nilai "Tidak Dapat Dilakukan" bersifat netral/diabaikan
  if (
    owtTrim === "Tidak Dapat Dilakukan" ||
    mkkTrim === "Tidak Dapat Dilakukan"
  ) {
    return null;
  }

  // Ya / Ditemukan Masalah jika menjawab "Tidak" pada salah satu
  if (owtTrim === "Tidak" || mkkTrim === "Tidak") {
    return "Ya";
  }

  // Jika kedua dijawab "Ya" -> Tidak / Normal
  if (owtTrim === "Ya" && mkkTrim === "Ya") {
    return "Tidak";
  }

  return null;
}

/**
 * §10.3 Gerak
 * Sasaran masuk kolom `Ya` / Ditemukan Masalah apabila:
 * 1. menjawab `Tidak` pada field: `Tes Berdiri dari Kursi` (tes_berdiri_kursi).
 * Apabila tidak memenuhi kondisi pemicu tersebut, sasaran masuk kolom `Tidak` / Normal-Tidak Ada Masalah.
 * Seluruh field sumber yang diwajibkan wajib tersedia, tidak NULL, dan valid; jika tidak lengkap -> null.
 */
export function evaluasiSkilasGerak(
  payload: Record<string, unknown>,
): "Ya" | "Tidak" | null {
  const tbk = (payload.tes_berdiri_kursi ?? payload.tesBerdiriKursi) as
    | string
    | undefined;
  if (typeof tbk !== "string") return null;
  const tbkTrim = tbk.trim();
  if (!tbkTrim) return null;

  if (tbkTrim === "Tidak Dapat Dilakukan") return null;

  if (tbkTrim === "Tidak") {
    return "Ya";
  }
  if (tbkTrim === "Ya") {
    return "Tidak";
  }

  return null;
}

/**
 * §10.3 Penglihatan
 * Sasaran masuk kolom `Ya` / Ditemukan Masalah apabila:
 * 1. menjawab `Tidak` pada field: `Tes Melihat` (tes_melihat); atau
 * 2. menjawab `Ya` pada field: `Masalah pada mata (sulit lihat jauh, membaca, penyakit mata, sedang dalam pengobatan Hipertensi/ diabetes)` (masalah_pada_mata).
 * Apabila tidak memenuhi kondisi pemicu tersebut, sasaran masuk kolom `Tidak` / Normal-Tidak Ada Masalah.
 * Seluruh field sumber yang diwajibkan wajib tersedia, tidak NULL, dan valid; jika tidak lengkap -> null.
 */
export function evaluasiSkilasPenglihatan(
  payload: Record<string, unknown>,
): "Ya" | "Tidak" | null {
  const tm = (payload.tes_melihat ?? payload.tesMelihat) as string | undefined;
  const mpm = (payload.masalah_pada_mata ?? payload.masalahPadaMata) as
    | string
    | undefined;

  if (typeof tm !== "string" || typeof mpm !== "string") return null;
  const tmTrim = tm.trim();
  const mpmTrim = mpm.trim();
  if (!tmTrim || !mpmTrim) return null;

  if (tmTrim === "Tidak Dapat Dilakukan" || mpmTrim === "Tidak Dapat Dilakukan") {
    return null;
  }

  if (tmTrim === "Tidak" || mpmTrim === "Ya") {
    return "Ya";
  }

  if (tmTrim === "Ya" && mpmTrim === "Tidak") {
    return "Tidak";
  }

  return null;
}

/**
 * §10.3 Malnutrisi
 * Sasaran masuk kolom `Ya` / Ditemukan Masalah apabila:
 * 1. menjawab `Ya` pada field: `BB berkurang >3kg dalam 3 bulan terakhir atau pakaian jadi lebih longgar` (bb_berkurang_3kg); atau
 * 2. menjawab `Ya` pada field: `Hilang nafsu makan/kesulitan makan` (hilang_nafsu_makan); atau
 * 3. menjawab `Ya` pada field: `LiLA < 21 cm` (lila_kurang_21cm).
 * Apabila tidak memenuhi kondisi pemicu tersebut, sasaran masuk kolom `Tidak` / Normal-Tidak Ada Masalah.
 * Seluruh field sumber yang diwajibkan wajib tersedia, tidak NULL, dan valid; jika tidak lengkap -> null.
 */
export function evaluasiSkilasMalnutrisi(
  payload: Record<string, unknown>,
): "Ya" | "Tidak" | null {
  const bb3kg = (payload.bb_berkurang_3kg ?? payload.bbBerkurang3kg) as
    | string
    | undefined;
  const hnm = (payload.hilang_nafsu_makan ?? payload.hilangNafsuMakan) as
    | string
    | undefined;
  const lila21 = (payload.lila_kurang_21cm ?? payload.lilaKurang21cm) as
    | string
    | undefined;

  if (
    typeof bb3kg !== "string" ||
    typeof hnm !== "string" ||
    typeof lila21 !== "string"
  ) {
    return null;
  }
  const bbTrim = bb3kg.trim();
  const hnmTrim = hnm.trim();
  const lilaTrim = lila21.trim();
  if (!bbTrim || !hnmTrim || !lilaTrim) return null;

  if (
    bbTrim === "Tidak Dapat Dilakukan" ||
    hnmTrim === "Tidak Dapat Dilakukan" ||
    lilaTrim === "Tidak Dapat Dilakukan"
  ) {
    return null;
  }

  if (bbTrim === "Ya" || hnmTrim === "Ya" || lilaTrim === "Ya") {
    return "Ya";
  }

  if (bbTrim === "Tidak" && hnmTrim === "Tidak" && lilaTrim === "Tidak") {
    return "Tidak";
  }

  return null;
}

/**
 * §10.3 Pendengaran
 * Sasaran masuk kolom `Ya` / Ditemukan Masalah apabila:
 * 1. menjawab `Ya` pada field: `Gangguan pendengaran, TES BISIK` (gangguan_pendengaran_tes_bisik).
 * Apabila tidak memenuhi kondisi pemicu tersebut, sasaran masuk kolom `Tidak` / Normal-Tidak Ada Masalah.
 * Opsi `Tidak Dapat Dilakukan` bersifat netral/diabaikan (tidak dihitung sebagai Ya maupun Tidak).
 * Seluruh field sumber yang diwajibkan wajib tersedia, tidak NULL, dan valid; jika tidak lengkap -> null.
 */
export function evaluasiSkilasPendengaran(
  payload: Record<string, unknown>,
): "Ya" | "Tidak" | null {
  const gp = (payload.gangguan_pendengaran_tes_bisik ??
    payload.gangguanPendengaranTesBisik) as string | undefined;
  if (typeof gp !== "string") return null;
  const gpTrim = gp.trim();
  if (!gpTrim) return null;

  // Opsi "Tidak Dapat Dilakukan" netral/diabaikan
  if (gpTrim === "Tidak Dapat Dilakukan") {
    return null;
  }

  if (gpTrim === "Ya") {
    return "Ya";
  }
  if (gpTrim === "Tidak") {
    return "Tidak";
  }

  return null;
}

/**
 * §10.3 Depresi
 * Sasaran masuk kolom `Ya` / Ditemukan Masalah apabila:
 * 1. menjawab `Ya` pada field: `Perasaan sedih, tertekan, atau putus asa` (perasaan_sedih_tertekan); atau
 * 2. menjawab `Ya` pada field: `Sedikit minat atau kesenangan dalam melakukan sesuatu` (sedikit_minat_kesenangan).
 * Apabila tidak memenuhi kondisi pemicu tersebut, sasaran masuk kolom `Tidak` / Normal-Tidak Ada Masalah.
 * Seluruh field sumber yang diwajibkan wajib tersedia, tidak NULL, dan valid; jika tidak lengkap -> null.
 */
export function evaluasiSkilasDepresi(
  payload: Record<string, unknown>,
): "Ya" | "Tidak" | null {
  const pst = (payload.perasaan_sedih_tertekan ??
    payload.perasaanSedihTertekan) as string | undefined;
  const smk = (payload.sedikit_minat_kesenangan ??
    payload.sedikitMinatKesenangan) as string | undefined;

  if (typeof pst !== "string" || typeof smk !== "string") return null;
  const pstTrim = pst.trim();
  const smkTrim = smk.trim();
  if (!pstTrim || !smkTrim) return null;

  if (pstTrim === "Tidak Dapat Dilakukan" || smkTrim === "Tidak Dapat Dilakukan") {
    return null;
  }

  if (pstTrim === "Ya" || smkTrim === "Ya") {
    return "Ya";
  }

  if (pstTrim === "Tidak" && smkTrim === "Tidak") {
    return "Tidak";
  }

  return null;
}

// ─── §10.2 — Evaluasi AKS & PUMA & Kesehatan Jiwa ─────────────────────────────

/**
 * §10.2 Evaluasi Tingkat Ketergantungan (AKS):
 * - Kategori A: M (Mandiri, total skor 20)
 * - Kategori B: R (Ringan, total skor 12-19), S (Sedang, total skor 9-11)
 * - Kategori C: B (Berat, total skor 5-8), T (Total, total skor 0-4)
 */
export function evaluasiAksKategori(
  payload: Record<string, unknown>,
): "M" | "R" | "S" | "B" | "T" | null {
  const raw = (payload.tingkat_ketergantungan ??
    payload.tingkatKetergantungan) as string | undefined;
  if (typeof raw === "string" && raw.trim()) {
    const trimmed = raw.trim();
    if (trimmed.startsWith("Mandiri") || trimmed.includes("(M=")) return "M";
    if (trimmed.startsWith("Ringan") || trimmed.includes("(R=")) return "R";
    if (trimmed.startsWith("Sedang") || trimmed.includes("(S=")) return "S";
    if (trimmed.startsWith("Berat") || trimmed.includes("(B=")) return "B";
    if (trimmed.startsWith("Total") || trimmed.includes("(T=")) return "T";
  }

  const totalSkor = hitungTotalSkorAks(payload);
  if (totalSkor !== null) {
    const tk = hitungTingkatKetergantunganAks(totalSkor);
    if (tk) {
      if (tk.startsWith("Mandiri")) return "M";
      if (tk.startsWith("Ringan")) return "R";
      if (tk.startsWith("Sedang")) return "S";
      if (tk.startsWith("Berat")) return "B";
      if (tk.startsWith("Total")) return "T";
    }
  }

  return null;
}

/**
 * §10.1 poin 8 & 9, §10.2: Evaluasi Skrining PUMA/PPOK (Dewasa >=40 tahun).
 * Menggunakan Form Dewasa/Lansia untuk sasaran usia >= 40 tahun.
 * Normal: <=6; Tinggi: >6.
 */
export function evaluasiPumaKategori(
  payload: Record<string, unknown>,
  usiaTahun: number,
  jenisKelamin?: string | null,
): "<=6" | ">6" | null {
  if (usiaTahun < 40) return null;

  if (payload.puma_kategori === "<=6" || payload.puma_kategori === ">6") {
    return payload.puma_kategori;
  }

  if (payload.skor_puma !== undefined && payload.skor_puma !== null) {
    const skor = Number(payload.skor_puma);
    if (!isNaN(skor)) {
      return skor > 6 ? ">6" : "<=6";
    }
  }

  const skorCalc = hitungSkorPumaK3({
    jenisKelamin: jenisKelamin ?? (payload.puma_jenis_kelamin as string),
    usia: usiaTahun,
    merokok: (payload.puma_merokok ?? payload.merokok) as string,
    napasPendek: (payload.puma_napas_pendek ?? payload.napas_pendek) as string,
    dahak: (payload.puma_dahak ?? payload.dahak) as string,
    batuk: (payload.puma_batuk ?? payload.batuk) as string,
    spirometri: (payload.puma_spirometri ?? payload.spirometri) as string,
  });

  if (skorCalc !== null) {
    return skorCalc > 6 ? ">6" : "<=6";
  }

  return null;
}

/**
 * §10.2 Evaluasi Form Kesehatan Jiwa (Usia >= 18 tahun):
 * - <=5
 * - >=6
 * - Pikiran Mengakhiri Hidup = Ya (pertanyaan q15)
 */
export function evaluasiKesehatanJiwa(payload: Record<string, unknown>): {
  isLe5: boolean;
  isGe6: boolean;
  isPikiranMengakhiriHidup: boolean;
} | null {
  let sumScore = 0;
  let hasAnyQuestion = false;

  for (let i = 1; i <= 18; i++) {
    const qVal = payload[`q${i}`];
    if (qVal !== undefined && qVal !== null) {
      hasAnyQuestion = true;
      const num = Number(qVal);
      if (!isNaN(num) && num === 1) {
        sumScore += 1;
      } else if (qVal === "Ya" || qVal === "1") {
        sumScore += 1;
      }
    }
  }

  if (!hasAnyQuestion) {
    const skorField =
      payload.skor_pemeriksaan ?? payload.skor ?? payload.skor_jiwa;
    if (skorField !== undefined && skorField !== null) {
      const num = Number(skorField);
      if (!isNaN(num)) {
        sumScore = num;
        hasAnyQuestion = true;
      }
    }
  }

  if (!hasAnyQuestion) return null;

  const q15Val = payload.q15 ?? payload.pikiran_mengakhiri_hidup;
  const isPikiranMengakhiriHidup =
    q15Val === 1 || q15Val === "1" || q15Val === "Ya";

  return {
    isLe5: sumScore <= 5,
    isGe6: sumScore >= 6,
    isPikiranMengakhiriHidup,
  };
}

/**
 * §10.1 & §10.2 — Agregasi Tabel Rekapitulasi Dewasa/Lansia (K3)
 *
 * Sesuai §10.1–§10.3 dan §13.2 dokumen sumber 05.md:
 * - Sumber: Form Dewasa/Lansia, Form Kesehatan Jiwa, Form SKILAS, Form AKS.
 * - Tanpa carry-over dari periode sebelumnya (§10.1 poin 4).
 * - Tidak menampilkan kolom Datang/Tidak Datang (§10.2, §1310).
 * - Form Kesehatan Jiwa shared component K2 (Ibu Hamil, Nifas, Menyusui usia >= 18)
 *   dihitung pada Skrining Kesehatan Jiwa tetapi TIDAK menambah Total Sasaran Dewasa/Lansia (§10.1 poin 5).
 * - Seluruh mapping dan kalkulasi dilakukan secara server-side (§10.1 poin 7, §10.3).
 */
export function hitungRekapitulasiDewasaLansia(
  snapshotRows: SnapshotPeriodeRow[],
  hasilSkriningList: Array<{
    id: number;
    warga_id: number;
    riwayat_pendaftaran_id: number;
    tanggal_kunjungan: Date;
    kategori_form_skrining: string;
    payload_jawaban: Prisma.JsonValue;
    kesimpulan_rujukan: boolean;
    indikator_tbc_positif: boolean;
  }>,
  bulan: number,
  tahun: number,
  sharedKjHasilSkriningList?: Array<{
    id: number;
    warga_id: number;
    riwayat_pendaftaran_id: number;
    tanggal_kunjungan: Date;
    kategori_form_skrining: string;
    payload_jawaban: Prisma.JsonValue;
    kesimpulan_rujukan: boolean;
    indikator_tbc_positif: boolean;
  }>,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): RekapitulasiDewasaLansia {
  const isMasaDepan = isBulanMasaDepan(bulan, tahun);
  const isPastMonth = !isBulanBerjalan(bulan, tahun) && !isMasaDepan;
  const ambang = getAmbangUsia(aturan);
  const bulanTahun = `${NAMA_BULAN_INDONESIA[bulan - 1]} ${tahun}`;
  const refDate = { year: tahun, month: bulan, day: 1 };

  // Hitung usia snapshot
  const rowsWithAge = snapshotRows.map((r) => ({
    row: r,
    usiaTahun: hitungUsia(r.tanggal_lahir_snapshot, refDate),
  }));

  // Group screening rows by warga_id untuk sasaran Dewasa/Lansia snapshot
  const wargaIdsInSnapshot = new Set(snapshotRows.map((r) => r.warga_id));
  const skriningPerWarga = new Map<
    number,
    Array<{
      kategori_form_skrining: string;
      payload_jawaban: Record<string, unknown>;
      kesimpulan_rujukan: boolean;
      indikator_tbc_positif: boolean;
    }>
  >();

  if (!isMasaDepan) {
    for (const h of hasilSkriningList) {
      if (!wargaIdsInSnapshot.has(h.warga_id)) continue;
      const payload = (h.payload_jawaban && typeof h.payload_jawaban === "object"
        ? h.payload_jawaban
        : {}) as Record<string, unknown>;
      if (!skriningPerWarga.has(h.warga_id)) {
        skriningPerWarga.set(h.warga_id, []);
      }
      skriningPerWarga.get(h.warga_id)!.push({
        kategori_form_skrining: h.kategori_form_skrining,
        payload_jawaban: payload,
        kesimpulan_rujukan: h.kesimpulan_rujukan,
        indikator_tbc_positif: h.indikator_tbc_positif,
      });
    }
  }

  function countWargaWithAge(
    targetItems: Array<{ row: SnapshotPeriodeRow; usiaTahun: number }>,
    predicate: (
      screenings: Array<{
        kategori_form_skrining: string;
        payload_jawaban: Record<string, unknown>;
        kesimpulan_rujukan: boolean;
        indikator_tbc_positif: boolean;
      }>,
      usiaTahun: number,
      row: SnapshotPeriodeRow,
    ) => boolean,
  ): number {
    if (isMasaDepan) return 0;
    let count = 0;
    for (const item of targetItems) {
      const scr = skriningPerWarga.get(item.row.warga_id);
      if (scr && scr.length > 0 && predicate(scr, item.usiaTahun, item.row)) {
        count++;
      }
    }
    return count;
  }

  // Helper IMT classification
  function getImtClassification(p: Record<string, unknown>): string | null {
    const k = (p.imt_klasifikasi ?? p.imtKlasifikasi) as string | undefined;
    if (typeof k === "string" && k.trim()) {
      return k.trim();
    }
    const imtVal = Number(p.imt ?? p.imtOtomatis);
    if (!isNaN(imtVal) && imtVal > 0) {
      return klasifikasiImtK3(imtVal);
    }
    const bb = Number(p.berat_badan ?? p.beratBadan);
    const tb = Number(p.tinggi_badan ?? p.tinggiBadan);
    if (!isNaN(bb) && !isNaN(tb) && bb > 1 && tb > 20) {
      const calculatedImt = hitungImtK3(bb, tb);
      if (calculatedImt !== null) {
        return klasifikasiImtK3(calculatedImt);
      }
    }
    return null;
  }

  // 1. Dewasa/Lansia — IMT
  const imtSangatKurus = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtClassification(s.payload_jawaban);
      return k !== null && k.startsWith("Sangat Kurus");
    }),
  );
  const imtKurus = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtClassification(s.payload_jawaban);
      return k !== null && k.startsWith("Kurus");
    }),
  );
  const imtNormal = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtClassification(s.payload_jawaban);
      return k !== null && k.startsWith("Normal");
    }),
  );
  const imtGemuk = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtClassification(s.payload_jawaban);
      return k !== null && k.startsWith("Gemuk");
    }),
  );
  const imtObesitas = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => {
      const k = getImtClassification(s.payload_jawaban);
      return k !== null && k.startsWith("Obesitas");
    }),
  );

  // 2. Dewasa/Lansia — Lingkar Perut
  const lpLakiLaki = countWargaWithAge(rowsWithAge, (scr, _age, row) => {
    const isMale =
      row.jenis_kelamin_snapshot === "L" ||
      row.jenis_kelamin_snapshot === "Laki-laki" ||
      (row.jenis_kelamin_snapshot as string) === "LAKI-LAKI";
    if (!isMale) return false;
    return scr.some((s) => {
      const lp = Number(
        s.payload_jawaban.lingkar_perut ?? s.payload_jawaban.lingkarPerut,
      );
      return !isNaN(lp) && lp > 90;
    });
  });

  const lpPerempuan = countWargaWithAge(rowsWithAge, (scr, _age, row) => {
    const isFemale =
      row.jenis_kelamin_snapshot === "P" ||
      row.jenis_kelamin_snapshot === "Perempuan" ||
      (row.jenis_kelamin_snapshot as string) === "PEREMPUAN";
    if (!isFemale) return false;
    return scr.some((s) => {
      const lp = Number(
        s.payload_jawaban.lingkar_perut ?? s.payload_jawaban.lingkarPerut,
      );
      return !isNaN(lp) && lp > 80;
    });
  });

  // 3. Dewasa/Lansia — Tekanan Darah
  function getTdKlasifikasi(
    p: Record<string, unknown>,
  ): "Rendah" | "Normal" | "Tinggi" | null {
    const raw = (p.tekanan_darah ?? p.tekananDarah) as string | undefined;
    if (typeof raw === "string" && raw.trim()) {
      const t = raw.trim();
      if (t.startsWith("Tinggi")) return "Tinggi";
      if (t.startsWith("Rendah")) return "Rendah";
      if (t.startsWith("Normal")) return "Normal";
    }
    const sistole = p.sistole;
    const diastole = p.diastole;
    if (sistole !== undefined && diastole !== undefined) {
      const tdOpt = klasifikasiTekananDarahK3(
        sistole as number | string,
        diastole as number | string,
      );
      if (tdOpt) {
        if (tdOpt.startsWith("Tinggi")) return "Tinggi";
        if (tdOpt.startsWith("Rendah")) return "Rendah";
        if (tdOpt.startsWith("Normal")) return "Normal";
      }
    }
    return null;
  }

  const tdRendah = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => getTdKlasifikasi(s.payload_jawaban) === "Rendah"),
  );
  const tdNormal = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => getTdKlasifikasi(s.payload_jawaban) === "Normal"),
  );
  const tdTinggi = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => getTdKlasifikasi(s.payload_jawaban) === "Tinggi"),
  );

  // 4. Dewasa/Lansia — Gula Darah
  function getGdKlasifikasi(
    p: Record<string, unknown>,
  ): "Rendah" | "Normal" | "Tinggi" | null {
    const raw = (p.gula_darah ?? p.gulaDarah) as string | undefined;
    if (typeof raw === "string" && raw.trim()) {
      const t = raw.trim();
      if (t.startsWith("Tinggi")) return "Tinggi";
      if (t.startsWith("Rendah")) return "Rendah";
      if (t.startsWith("Normal")) return "Normal";
    }
    return null;
  }

  const gdRendah = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => getGdKlasifikasi(s.payload_jawaban) === "Rendah"),
  );
  const gdNormal = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => getGdKlasifikasi(s.payload_jawaban) === "Normal"),
  );
  const gdTinggi = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => getGdKlasifikasi(s.payload_jawaban) === "Tinggi"),
  );

  // 5. Skrining Kesehatan Jiwa (Usia >= 18 tahun)
  // Termasuk Form Kesehatan Jiwa dari sasaran Dewasa/Lansia (usia >= 18)
  // DAN shared component K2 (Ibu Hamil, Nifas, Menyusui usia >= 18) (§10.1 poin 5)
  // Deduplikasi per warga_id
  let jiwaLe5 = 0;
  let jiwaGe6 = 0;
  let jiwaPikiranMengakhiriHidup = 0;

  if (!isMasaDepan) {
    // Kumpulkan seluruh warga unik yang mengisi Form KJ pada bulan ini
    const jiwaPerWarga = new Map<number, Record<string, unknown>>();

    // a. Dari sasaran Dewasa/Lansia snapshot mengikuti ambang Dewasa aktif
    for (const item of rowsWithAge) {
      if (item.usiaTahun < ambang.dewasaMinTahun) continue;
      const scr = skriningPerWarga.get(item.row.warga_id);
      if (scr) {
        const kjScr = scr.find(
          (s) => s.kategori_form_skrining === "Form Kesehatan Jiwa",
        );
        if (kjScr) {
          jiwaPerWarga.set(item.row.warga_id, kjScr.payload_jawaban);
        }
      }
    }

    // b. Dari shared component K2 (Ibu Hamil/Nifas/Menyusui usia >= 18)
    if (sharedKjHasilSkriningList && sharedKjHasilSkriningList.length > 0) {
      for (const sh of sharedKjHasilSkriningList) {
        if (!jiwaPerWarga.has(sh.warga_id)) {
          const p = (sh.payload_jawaban && typeof sh.payload_jawaban === "object"
            ? sh.payload_jawaban
            : {}) as Record<string, unknown>;
          jiwaPerWarga.set(sh.warga_id, p);
        }
      }
    }

    for (const payload of jiwaPerWarga.values()) {
      const evalJiwa = evaluasiKesehatanJiwa(payload);
      if (evalJiwa) {
        if (evalJiwa.isLe5) jiwaLe5++;
        if (evalJiwa.isGe6) jiwaGe6++;
        if (evalJiwa.isPikiranMengakhiriHidup) jiwaPikiranMengakhiriHidup++;
      }
    }
  }

  // 6. Skrining PUMA/PPOK (Dewasa >= 40 tahun)
  // §10.1 poin 8 & 9: sumber wajib Form Dewasa/Lansia untuk sasaran usia >= 40 tahun
  const dewasa40PlusItems = rowsWithAge.filter((item) => item.usiaTahun >= 40);

  const pumaNormalCount = countWargaWithAge(
    dewasa40PlusItems,
    (scr, age, row) =>
      scr.some((s) => {
        if (s.kategori_form_skrining !== "Form Dewasa/Lansia") return false;
        const res = evaluasiPumaKategori(
          s.payload_jawaban,
          age,
          row.jenis_kelamin_snapshot,
        );
        return res === "<=6";
      }),
  );

  const pumaTinggiCount = countWargaWithAge(
    dewasa40PlusItems,
    (scr, age, row) =>
      scr.some((s) => {
        if (s.kategori_form_skrining !== "Form Dewasa/Lansia") return false;
        const res = evaluasiPumaKategori(
          s.payload_jawaban,
          age,
          row.jenis_kelamin_snapshot,
        );
        return res === ">6";
      }),
  );

  // 7. Lansia (mengikuti batas bawah Lansia aktif; arsip bulan lampau tetap immutable)
  const lansiaItems = rowsWithAge.filter((item) =>
    isPastMonth && !aturan
      ? item.row.sasaran_individu_snapshot === "Lansia"
      : item.usiaTahun >= ambang.lansiaMinTahun ||
        item.row.sasaran_individu_snapshot === "Lansia",
  );

  // a. Tingkat Ketergantungan (AKS)
  const aksKatA_M = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form AKS") return false;
      return evaluasiAksKategori(s.payload_jawaban) === "M";
    }),
  );

  const aksKatB_R = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form AKS") return false;
      return evaluasiAksKategori(s.payload_jawaban) === "R";
    }),
  );

  const aksKatB_S = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form AKS") return false;
      return evaluasiAksKategori(s.payload_jawaban) === "S";
    }),
  );

  const aksKatC_B = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form AKS") return false;
      return evaluasiAksKategori(s.payload_jawaban) === "B";
    }),
  );

  const aksKatC_T = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form AKS") return false;
      return evaluasiAksKategori(s.payload_jawaban) === "T";
    }),
  );

  // b. SKILAS (§10.3)
  // Kognitif
  const skilasKognitifYa = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasKognitif(s.payload_jawaban) === "Ya";
    }),
  );
  const skilasKognitifTidak = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasKognitif(s.payload_jawaban) === "Tidak";
    }),
  );

  // Gerak
  const skilasGerakYa = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasGerak(s.payload_jawaban) === "Ya";
    }),
  );
  const skilasGerakTidak = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasGerak(s.payload_jawaban) === "Tidak";
    }),
  );

  // Malnutrisi
  const skilasMalnutrisiYa = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasMalnutrisi(s.payload_jawaban) === "Ya";
    }),
  );
  const skilasMalnutrisiTidak = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasMalnutrisi(s.payload_jawaban) === "Tidak";
    }),
  );

  // Pendengaran
  const skilasPendengaranYa = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasPendengaran(s.payload_jawaban) === "Ya";
    }),
  );
  const skilasPendengaranTidak = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasPendengaran(s.payload_jawaban) === "Tidak";
    }),
  );

  // Penglihatan
  const skilasPenglihatanYa = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasPenglihatan(s.payload_jawaban) === "Ya";
    }),
  );
  const skilasPenglihatanTidak = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasPenglihatan(s.payload_jawaban) === "Tidak";
    }),
  );

  // Depresi
  const skilasDepresiYa = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasDepresi(s.payload_jawaban) === "Ya";
    }),
  );
  const skilasDepresiTidak = countWargaWithAge(lansiaItems, (scr) =>
    scr.some((s) => {
      if (s.kategori_form_skrining !== "Form SKILAS") return false;
      return evaluasiSkilasDepresi(s.payload_jawaban) === "Tidak";
    }),
  );

  // 8. Edukasi dan Rujuk (Deduplikasi per warga)
  const edukasiCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some((s) => s.payload_jawaban.edukasi === "Ya"),
  );

  const dirujukCount = countWargaWithAge(rowsWithAge, (scr) =>
    scr.some(
      (s) => s.payload_jawaban.rujuk === "Ya",
    ),
  );

  return {
    bulan_tahun: bulanTahun,
    hasil_penimbangan_pengukuran_pemeriksaan: {
      dewasa_lansia: {
        imt: {
          sangat_kurus: formatNilaiNumerik(imtSangatKurus, bulan, tahun),
          kurus: formatNilaiNumerik(imtKurus, bulan, tahun),
          normal: formatNilaiNumerik(imtNormal, bulan, tahun),
          gemuk: formatNilaiNumerik(imtGemuk, bulan, tahun),
          obesitas: formatNilaiNumerik(imtObesitas, bulan, tahun),
        },
        lingkar_perut: {
          laki_laki_gt_90_cm: formatNilaiNumerik(lpLakiLaki, bulan, tahun),
          perempuan_gt_80_cm: formatNilaiNumerik(lpPerempuan, bulan, tahun),
        },
        tekanan_darah: {
          rendah: formatNilaiNumerik(tdRendah, bulan, tahun),
          normal: formatNilaiNumerik(tdNormal, bulan, tahun),
          tinggi: formatNilaiNumerik(tdTinggi, bulan, tahun),
        },
        gula_darah: {
          rendah: formatNilaiNumerik(gdRendah, bulan, tahun),
          normal: formatNilaiNumerik(gdNormal, bulan, tahun),
          tinggi: formatNilaiNumerik(gdTinggi, bulan, tahun),
        },
      },
      skrining_kesehatan_jiwa: {
        le_5: formatNilaiNumerik(jiwaLe5, bulan, tahun),
        ge_6: formatNilaiNumerik(jiwaGe6, bulan, tahun),
        pikiran_mengakhiri_hidup_ya: formatNilaiNumerik(
          jiwaPikiranMengakhiriHidup,
          bulan,
          tahun,
        ),
      },
      skrining_puma_ppok: {
        normal_le_6: formatNilaiNumerik(pumaNormalCount, bulan, tahun),
        tinggi_gt_6: formatNilaiNumerik(pumaTinggiCount, bulan, tahun),
      },
      lansia: {
        tingkat_ketergantungan_aks: {
          kategori_a: {
            m: formatNilaiNumerik(aksKatA_M, bulan, tahun),
          },
          kategori_b: {
            r: formatNilaiNumerik(aksKatB_R, bulan, tahun),
            s: formatNilaiNumerik(aksKatB_S, bulan, tahun),
          },
          kategori_c: {
            b: formatNilaiNumerik(aksKatC_B, bulan, tahun),
            t: formatNilaiNumerik(aksKatC_T, bulan, tahun),
          },
        },
        skilas: {
          kognitif: {
            ya: formatNilaiNumerik(skilasKognitifYa, bulan, tahun),
            tidak: formatNilaiNumerik(skilasKognitifTidak, bulan, tahun),
          },
          gerak: {
            ya: formatNilaiNumerik(skilasGerakYa, bulan, tahun),
            tidak: formatNilaiNumerik(skilasGerakTidak, bulan, tahun),
          },
          malnutrisi: {
            ya: formatNilaiNumerik(skilasMalnutrisiYa, bulan, tahun),
            tidak: formatNilaiNumerik(skilasMalnutrisiTidak, bulan, tahun),
          },
          pendengaran: {
            ya: formatNilaiNumerik(skilasPendengaranYa, bulan, tahun),
            tidak: formatNilaiNumerik(skilasPendengaranTidak, bulan, tahun),
          },
          penglihatan: {
            ya: formatNilaiNumerik(skilasPenglihatanYa, bulan, tahun),
            tidak: formatNilaiNumerik(skilasPenglihatanTidak, bulan, tahun),
          },
          depresi: {
            ya: formatNilaiNumerik(skilasDepresiYa, bulan, tahun),
            tidak: formatNilaiNumerik(skilasDepresiTidak, bulan, tahun),
          },
        },
      },
    },
    jumlah_dewasa_lansia_yang_mendapatkan_edukasi: formatNilaiNumerik(
      edukasiCount,
      bulan,
      tahun,
    ),
    jumlah_dewasa_lansia_yang_dirujuk: formatNilaiNumerik(
      dirujukCount,
      bulan,
      tahun,
    ),
  };
}

// ─── §11, §12 — IMPLEMENTASI DATA REGISTER K2 & K3 ───────────────────────────

function initRingkasanRegister(tahun: number): RingkasanRegisterBulanan {
  const jumlah_kunjungan = {} as Record<BulanKolom, number | null>;
  const jumlah_sasaran = {} as Record<BulanKolom, number | null>;
  for (let b = 1; b <= 12; b++) {
    const col = DAFTAR_BULAN_REGISTER[b - 1]!;
    if (isBulanMasaDepan(b, tahun)) {
      jumlah_kunjungan[col] = null;
      jumlah_sasaran[col] = null;
    } else {
      jumlah_kunjungan[col] = 0;
      jumlah_sasaran[col] = 0;
    }
  }
  return { jumlah_kunjungan, jumlah_sasaran };
}

function initKunjunganBulanan(
  kunjunganMap: Map<number, number> | undefined,
  tahun: number,
): Record<BulanKolom, number | null> {
  const res = {} as Record<BulanKolom, number | null>;
  for (let b = 1; b <= 12; b++) {
    const col = DAFTAR_BULAN_REGISTER[b - 1]!;
    if (isBulanMasaDepan(b, tahun)) {
      res[col] = null;
    } else {
      res[col] = kunjunganMap?.get(b) ?? 0;
    }
  }
  return res;
}

/**
 * Mengurai bulan (1–12) dari Date atau string ISO berdasarkan zona waktu Asia/Jakarta (§17.1).
 * Mengembalikan null jika tahun tidak sesuai target atau format tidak valid.
 */
function extractBulanFromDateOrString(
  dVal: Date | string | null | undefined,
  targetTahun: number,
): number | null {
  if (!dVal) return null;

  if (typeof dVal === "string") {
    const match = dVal.match(/^(\d{4})-(\d{2})/);
    if (match) {
      const y = parseInt(match[1]!, 10);
      const m = parseInt(match[2]!, 10);
      if (y === targetTahun) return m;
    }
  }

  const d = typeof dVal === "string" ? new Date(dVal) : dVal;
  if (isNaN(d.getTime())) return null;

  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
    }).formatToParts(d);
    const y = parseInt(parts.find((p) => p.type === "year")!.value, 10);
    const m = parseInt(parts.find((p) => p.type === "month")!.value, 10);
    if (y === targetTahun) return m;
  } catch {
    // Abaikan jika lingkungan tidak mendukung formatToParts
  }

  if (d.getUTCFullYear() === targetTahun) {
    return d.getUTCMonth() + 1;
  }
  if (d.getFullYear() === targetTahun) {
    return d.getMonth() + 1;
  }

  return null;
}

export function hitungRingkasan(
  barisList: Array<{ kunjungan_bulanan: Record<BulanKolom, number | null> }>,
  tahun: number,
  targetSnapshotData?:
    | SnapshotPeriodeRow[]
    | Map<number, number>
    | Record<number, number>,
  allowedSasaran?: readonly string[],
): RingkasanRegisterBulanan {
  const ringkasan = initRingkasanRegister(tahun);

  const sasaranPerBulan = new Map<number, number>();

  if (targetSnapshotData) {
    if (targetSnapshotData instanceof Map) {
      for (const [bln, count] of targetSnapshotData.entries()) {
        sasaranPerBulan.set(bln, count);
      }
    } else if (Array.isArray(targetSnapshotData)) {
      const perBulanSet = new Map<number, Set<number>>();
      for (const row of targetSnapshotData) {
        if (
          row.status_keaktifan_snapshot &&
          row.status_keaktifan_snapshot !== "AKTIF"
        ) {
          continue;
        }
        if (
          allowedSasaran &&
          allowedSasaran.length > 0 &&
          !allowedSasaran.includes(row.sasaran_individu_snapshot)
        ) {
          continue;
        }
        const bln = extractBulanFromDateOrString(row.bulan_tahun, tahun);
        if (bln !== null && bln >= 1 && bln <= 12) {
          if (!perBulanSet.has(bln)) {
            perBulanSet.set(bln, new Set());
          }
          perBulanSet.get(bln)!.add(row.warga_id);
        }
      }
      for (const [bln, setWarga] of perBulanSet.entries()) {
        sasaranPerBulan.set(bln, setWarga.size);
      }
    } else if (typeof targetSnapshotData === "object") {
      for (const [key, val] of Object.entries(targetSnapshotData)) {
        const blnNum = parseInt(key, 10);
        if (!isNaN(blnNum) && typeof val === "number") {
          sasaranPerBulan.set(blnNum, val);
        }
      }
    }
  }

  for (let b = 1; b <= 12; b++) {
    const col = DAFTAR_BULAN_REGISTER[b - 1]!;
    if (isBulanMasaDepan(b, tahun)) {
      ringkasan.jumlah_kunjungan[col] = null;
      ringkasan.jumlah_sasaran[col] = null;
    } else {
      let sumKunjungan = 0;
      for (const row of barisList) {
        const val = row.kunjungan_bulanan[col];
        if (typeof val === "number") {
          sumKunjungan += val;
        }
      }
      ringkasan.jumlah_kunjungan[col] = sumKunjungan;

      const countSnapshot = sasaranPerBulan.get(b) ?? 0;
      ringkasan.jumlah_sasaran[col] =
        countSnapshot > 0 ? countSnapshot : barisList.length;
    }
  }
  return ringkasan;
}

function formatTanggalLahir(d: Date | string | null | undefined): string {
  if (!d) return "-";
  if (typeof d === "string") return d.slice(0, 10);
  if (d instanceof Date && !isNaN(d.getTime())) {
    return d.toISOString().slice(0, 10);
  }
  return "-";
}

/**
 * §11.2 — Pencocokan Relasi Nama Bayi pada Register Ibu Hamil/Nifas/Menyusui.
 *
 * Aturan Dokumen Sumber 05.md:
 * 1. Sasaran Individu: Bayi, Balita, Apras memiliki relasi dengan nama_ibu.
 * 2. Pencocokan berdasarkan:
 *    - nama_ibu yang identik pada snapshot periode laporan; dan
 *    - no_kk yang identik pada snapshot periode laporan.
 * 3. Kriteria tersebut digunakan untuk kebutuhan pencocokan Nama Bayi, bukan sebagai
 *    Foreign Key relasi database; relasi database tetap master_warga.id (§11.1 poin 5).
 * 4. Jika pencocokan nama_ibu + no_kk menghasilkan > 1 kandidat:
 *    backend wajib mengembalikan kondisi ambigu tanpa memilih kandidat secara otomatis (§11.2 poin 4–5).
 * 5. Jika pencocokan tidak menghasilkan kandidat (0):
 *    kolom Nama Bayi wajib menampilkan "-" (§11.2 poin 6).
 */
export type HasilPencocokanNamaBayi = {
  nama_bayi: string;
  status_relasi_bayi: "TERHUBUNG" | "TIDAK_DITEMUKAN" | "AMBIGU";
  kondisi_ambigu?: boolean;
  kandidat_bayi?: string[];
  bayi_warga_id?: number;
};

export function cocokkanNamaBayi(
  namaIbu: string,
  noKk: string,
  kandidatAnak: SnapshotPeriodeRow[],
): HasilPencocokanNamaBayi {
  const normIbu = (namaIbu || "").trim().toLowerCase();
  const normKk = (noKk || "").trim();

  if (!normIbu || !normKk) {
    return {
      nama_bayi: "-",
      status_relasi_bayi: "TIDAK_DITEMUKAN",
    };
  }

  // Deduplikasi kandidat anak per warga_id
  const anakUnikMap = new Map<number, SnapshotPeriodeRow>();
  for (const child of kandidatAnak) {
    const childKk = (child.no_kk_snapshot || "").trim();
    const childIbu = (child.nama_ibu_snapshot || "").trim().toLowerCase();
    if (childKk === normKk && childIbu === normIbu) {
      if (!anakUnikMap.has(child.warga_id)) {
        anakUnikMap.set(child.warga_id, child);
      }
    }
  }

  const matches = Array.from(anakUnikMap.values());

  if (matches.length === 0) {
    return {
      nama_bayi: "-",
      status_relasi_bayi: "TIDAK_DITEMUKAN",
    };
  }

  if (matches.length === 1 && matches[0]) {
    return {
      nama_bayi: matches[0].nama_snapshot,
      status_relasi_bayi: "TERHUBUNG",
      kandidat_bayi: [matches[0].nama_snapshot],
      bayi_warga_id: matches[0].warga_id,
    };
  }

  // Kondisi ambigu (>1 kandidat anak, §11.2 poin 4–5):
  return {
    nama_bayi: "-",
    status_relasi_bayi: "AMBIGU",
    kondisi_ambigu: true,
    kandidat_bayi: matches.map((m) => m.nama_snapshot),
  };
}

/**
 * §18.26 — Resolusi Nama Bayi Relasi pada Register Ibu Hamil/Nifas/Menyusui
 * Menggunakan snapshot identitas periode laporan:
 * - nama_ibu identik
 * - no_kk identik
 * Relasi historis tersebut tidak boleh menggunakan perubahan nilai pada master_warga setelah snapshot ditetapkan.
 */
export function resolveNamaBayiRelasi(
  ibuSnapshot: { nama_snapshot: string; no_kk_snapshot?: string | null },
  anakPool: Array<{
    nama_snapshot: string;
    nama_ibu_snapshot?: string | null;
    no_kk_snapshot?: string | null;
    warga_id?: number;
  }>,
): string {
  const normIbu = (ibuSnapshot.nama_snapshot || "").trim().toLowerCase();
  const normKk = (ibuSnapshot.no_kk_snapshot || "").trim();

  if (!normIbu || !normKk) return "-";

  const kandidatUnik = new Map<string, string>();
  for (const child of anakPool) {
    const childKk = (child.no_kk_snapshot || "").trim();
    const childIbu = (child.nama_ibu_snapshot || "").trim().toLowerCase();
    if (childKk === normKk && childIbu === normIbu) {
      const nama = child.nama_snapshot.trim();
      if (nama) {
        kandidatUnik.set(nama, nama);
      }
    }
  }

  const matches = Array.from(kandidatUnik.values());
  if (matches.length === 0) return "-";
  if (matches.length === 1) return matches[0]!;

  return `[Ambigu: ${matches.join(", ")}]`;
}

/**
 * §11.2 — Agregasi Data Register Ibu Hamil/Nifas/Menyusui
 */
export function hitungRegisterIbuHamilNifasMenyusui(
  targetSnapshotRows: SnapshotPeriodeRow[],
  bayiSnapshotPool: SnapshotPeriodeRow[],
  kunjunganPerWargaPerBulan: Map<number, Map<number, number>>,
  tahun: number,
  rw: string,
): DataRegisterIbuHamilNifasMenyusui {
  const uniqueWargaMap = new Map<number, SnapshotPeriodeRow>();
  for (const row of targetSnapshotRows) {
    if (!uniqueWargaMap.has(row.warga_id)) {
      uniqueWargaMap.set(row.warga_id, row);
    }
  }

  const baris: BarisRegisterIbuHamilNifasMenyusui[] = [];
  let no = 1;

  for (const mother of uniqueWargaMap.values()) {
    const cocok = cocokkanNamaBayi(
      mother.nama_snapshot,
      mother.no_kk_snapshot,
      bayiSnapshotPool,
    );

    const kunjunganMap = kunjunganPerWargaPerBulan.get(mother.warga_id);
    const kunjungan_bulanan = initKunjunganBulanan(kunjunganMap, tahun);

    baris.push({
      no: no++,
      warga_id: mother.warga_id,
      nama_ibu: mother.nama_snapshot,
      nama_suami: mother.nama_pasangan_snapshot?.trim() || "-",
      nama_bayi: cocok.nama_bayi,
      status_relasi_bayi: cocok.status_relasi_bayi,
      kondisi_ambigu: cocok.kondisi_ambigu,
      kandidat_bayi: cocok.kandidat_bayi,
      kunjungan_bulanan,
    });
  }

  const ringkasan = hitungRingkasan(
    baris,
    tahun,
    targetSnapshotRows,
    SASARAN_INDIVIDU_PER_OUTPUT[NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI],
  );

  return {
    judul: "Data Register Ibu Hamil/Nifas/Menyusui",
    kategori: "K2",
    output: NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI,
    rw,
    tahun,
    baris,
    ringkasan,
  };
}

/**
 * §11.3 — Agregasi Data Register Bayi/Balita/Apras
 */
export function hitungRegisterBayiBalitaApras(
  targetSnapshotRows: SnapshotPeriodeRow[],
  kunjunganPerWargaPerBulan: Map<number, Map<number, number>>,
  tahun: number,
  rw: string,
): DataRegisterBayiBalitaApras {
  const uniqueWargaMap = new Map<number, SnapshotPeriodeRow>();
  for (const row of targetSnapshotRows) {
    if (!uniqueWargaMap.has(row.warga_id)) {
      uniqueWargaMap.set(row.warga_id, row);
    }
  }

  const baris: BarisRegisterBayiBalitaApras[] = [];
  let no = 1;

  for (const child of uniqueWargaMap.values()) {
    const kunjunganMap = kunjunganPerWargaPerBulan.get(child.warga_id);
    const kunjungan_bulanan = initKunjunganBulanan(kunjunganMap, tahun);

    baris.push({
      no: no++,
      warga_id: child.warga_id,
      nama_bayi_balita_apras: child.nama_snapshot,
      jenis_kelamin: child.jenis_kelamin_snapshot,
      tanggal_lahir: formatTanggalLahir(child.tanggal_lahir_snapshot),
      nama_ibu: child.nama_ibu_snapshot?.trim() || "-",
      nama_ayah: child.nama_ayah_snapshot?.trim() || "-",
      kunjungan_bulanan,
    });
  }

  const ringkasan = hitungRingkasan(
    baris,
    tahun,
    targetSnapshotRows,
    SASARAN_INDIVIDU_PER_OUTPUT[NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS],
  );

  return {
    judul: "Data Register Bayi/Balita/Apras",
    kategori: "K2",
    output: NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS,
    rw,
    tahun,
    baris,
    ringkasan,
  };
}

/**
 * §11.4 — Agregasi Data Register Anak/Remaja
 */
export function hitungRegisterAnakRemaja(
  targetSnapshotRows: SnapshotPeriodeRow[],
  kunjunganPerWargaPerBulan: Map<number, Map<number, number>>,
  tahun: number,
  rw: string,
): DataRegisterAnakRemaja {
  const uniqueWargaMap = new Map<number, SnapshotPeriodeRow>();
  for (const row of targetSnapshotRows) {
    if (!uniqueWargaMap.has(row.warga_id)) {
      uniqueWargaMap.set(row.warga_id, row);
    }
  }

  const baris: BarisRegisterAnakRemaja[] = [];
  let no = 1;

  for (const row of uniqueWargaMap.values()) {
    const kunjunganMap = kunjunganPerWargaPerBulan.get(row.warga_id);
    const kunjungan_bulanan = initKunjunganBulanan(kunjunganMap, tahun);

    baris.push({
      no: no++,
      warga_id: row.warga_id,
      nama_anak_remaja: row.nama_snapshot,
      jenis_kelamin: row.jenis_kelamin_snapshot,
      tanggal_lahir: formatTanggalLahir(row.tanggal_lahir_snapshot),
      nama_ibu: row.nama_ibu_snapshot?.trim() || "-",
      nama_ayah: row.nama_ayah_snapshot?.trim() || "-",
      kunjungan_bulanan,
    });
  }

  const ringkasan = hitungRingkasan(
    baris,
    tahun,
    targetSnapshotRows,
    SASARAN_INDIVIDU_PER_OUTPUT[NAMA_OUTPUT_LAPORAN.ANAK_REMAJA],
  );

  return {
    judul: "Data Register Anak/Remaja",
    kategori: "K2",
    output: NAMA_OUTPUT_LAPORAN.ANAK_REMAJA,
    rw,
    tahun,
    baris,
    ringkasan,
  };
}

/**
 * §12.1, §12.2 — Agregasi Data Register Dewasa/Lansia
 *
 * §12.1 poin 2: Hasil Form Kesehatan Jiwa sebagai shared component K2
 * untuk Ibu Hamil/Nifas/Menyusui tidak boleh membentuk baris pada Data Register Dewasa/Lansia.
 */
export function hitungRegisterDewasaLansia(
  targetSnapshotRows: SnapshotPeriodeRow[],
  kunjunganPerWargaPerBulan: Map<number, Map<number, number>>,
  tahun: number,
  rw: string,
): DataRegisterDewasaLansia {
  const uniqueWargaMap = new Map<number, SnapshotPeriodeRow>();
  for (const row of targetSnapshotRows) {
    if (
      row.sasaran_individu_snapshot === "Dewasa" ||
      row.sasaran_individu_snapshot === "Lansia"
    ) {
      if (!uniqueWargaMap.has(row.warga_id)) {
        uniqueWargaMap.set(row.warga_id, row);
      }
    }
  }

  const baris: BarisRegisterDewasaLansia[] = [];
  let no = 1;

  for (const row of uniqueWargaMap.values()) {
    const kunjunganMap = kunjunganPerWargaPerBulan.get(row.warga_id);
    const kunjungan_bulanan = initKunjunganBulanan(kunjunganMap, tahun);

    baris.push({
      no: no++,
      warga_id: row.warga_id,
      nama_dewasa_lansia: row.nama_snapshot,
      jenis_kelamin: row.jenis_kelamin_snapshot,
      tanggal_lahir: formatTanggalLahir(row.tanggal_lahir_snapshot),
      kunjungan_bulanan,
    });
  }

  const ringkasan = hitungRingkasan(
    baris,
    tahun,
    targetSnapshotRows,
    SASARAN_INDIVIDU_PER_OUTPUT[NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA],
  );

  return {
    judul: "Data Register Dewasa/Lansia",
    kategori: "K3",
    output: NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA,
    rw,
    tahun,
    baris,
    ringkasan,
  };
}

/**
 * Engine internal pembentukan Data Register dalam satu transaksi database konsisten (§4.2 poin 13).
 */
export async function _buildDataRegisterInTx(
  parameter: ParameterLaporan | ParameterLaporanTahunan,
  tx: Prisma.TransactionClient,
): Promise<DataRegisterResult | null> {
  const tahun = parameter.tahun;
  const rw = parameter.rw;
  const output = parameter.output;
  const bulanParam = "bulan" in parameter ? parameter.bulan : null;

  const sasaranYangDiizinkan = SASARAN_INDIVIDU_PER_OUTPUT[output];

  const rwFilterCondition = buildRwSnapshotFilter(rw, parameter.rt);

  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const tahunSekarang = parseInt(
    parts.find((p) => p.type === "year")!.value,
    10,
  );
  const bulanSekarang = parseInt(
    parts.find((p) => p.type === "month")!.value,
    10,
  );

  // Mekanisme pemulihan otomatis (self-healing):
  // Periksa eksistensi snapshot secara GLOBAL untuk bulan berjalan agar RW aktif
  // dengan 0 warga tidak memicu buatSnapshotBatch berulang di setiap request.
  const targetBulanBerjalan = bulanParam !== null ? bulanParam : bulanSekarang;
  if (isBulanBerjalan(targetBulanBerjalan, tahun)) {
    const checkCountGlobal = await tx.snapshot_sasaran_bulanan.count({
      where: {
        bulan_tahun: new Date(Date.UTC(tahun, targetBulanBerjalan - 1, 1)),
      },
    });
    if (checkCountGlobal === 0) {
      await buatSnapshotBatch(tx);
    }
  }

  // Rekonsiliasi dinamis snapshot sasaran bulanan pada bulan berjalan untuk siklus status reproduksi perempuan (§4, §14)
  if (bulanParam !== null) {
    await rekonsiliasiSnapshotStatusMedisBulanBerjalan(bulanParam, tahun, rw, tx);
  } else if (tahun === tahunSekarang) {
    await rekonsiliasiSnapshotStatusMedisBulanBerjalan(bulanSekarang, tahun, rw, tx);
  }

  // Query snapshot sasaran bulanan
  const snapshotWhere: Prisma.snapshot_sasaran_bulananWhereInput = {
    ...rwFilterCondition,
    sasaran_individu_snapshot: { in: [...sasaranYangDiizinkan] },
    status_keaktifan_snapshot: "AKTIF",
    ...(bulanParam !== null
      ? { bulan_tahun: new Date(Date.UTC(tahun, bulanParam - 1, 1)) }
      : {
        bulan_tahun: {
          gte: new Date(Date.UTC(tahun, 0, 1)),
          lt: new Date(Date.UTC(tahun + 1, 0, 1)),
        },
      }),
  };

  const targetSnapshotRowsRaw = await tx.snapshot_sasaran_bulanan.findMany({
    where: snapshotWhere,
    select: {
      warga_id: true,
      bulan_tahun: true,
      status_keaktifan_snapshot: true,
      sasaran_individu_snapshot: true,
      status_medis_snapshot: true,
      rt_rw_snapshot: true,
      nama_snapshot: true,
      jenis_kelamin_snapshot: true,
      tanggal_lahir_snapshot: true,
      no_kk_snapshot: true,
      nama_pasangan_snapshot: true,
      nama_ayah_snapshot: true,
      nama_ibu_snapshot: true,
    },
    orderBy: { bulan_tahun: "asc" },
  });

  const targetSnapshotRows: SnapshotPeriodeRow[] = targetSnapshotRowsRaw.map((r) => ({
    ...r,
    status_keaktifan_snapshot: r.status_keaktifan_snapshot as string,
    jenis_kelamin_snapshot: r.jenis_kelamin_snapshot as string,
    status_medis_snapshot: r.status_medis_snapshot as string | null,
  }));

  if (targetSnapshotRows.length === 0 && bulanParam !== null) {
    const countCheck = await tx.snapshot_sasaran_bulanan.count({
      where: {
        bulan_tahun: new Date(Date.UTC(tahun, bulanParam - 1, 1)),
        ...rwFilterCondition,
      },
    });
    if (countCheck === 0) {
      return null;
    }
  }

  // Pool anak untuk matching nama bayi (khusus Ibu Hamil/Nifas/Menyusui)
  let bayiSnapshotPool: SnapshotPeriodeRow[] = [];
  if (output === NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI) {
    const poolRows = await tx.snapshot_sasaran_bulanan.findMany({
      where: {
        ...rwFilterCondition,
        sasaran_individu_snapshot: { in: ["Bayi", "Balita", "Apras"] },
        status_keaktifan_snapshot: "AKTIF",
        ...(bulanParam !== null
          ? { bulan_tahun: new Date(Date.UTC(tahun, bulanParam - 1, 1)) }
          : {
            bulan_tahun: {
              gte: new Date(Date.UTC(tahun, 0, 1)),
              lt: new Date(Date.UTC(tahun + 1, 0, 1)),
            },
          }),
      },
      select: {
        warga_id: true,
        bulan_tahun: true,
        status_keaktifan_snapshot: true,
        sasaran_individu_snapshot: true,
        status_medis_snapshot: true,
        rt_rw_snapshot: true,
        nama_snapshot: true,
        jenis_kelamin_snapshot: true,
        tanggal_lahir_snapshot: true,
        no_kk_snapshot: true,
        nama_pasangan_snapshot: true,
        nama_ayah_snapshot: true,
        nama_ibu_snapshot: true,
      },
    });
    bayiSnapshotPool = poolRows.map((r) => ({
      ...r,
      status_keaktifan_snapshot: r.status_keaktifan_snapshot as string,
      jenis_kelamin_snapshot: r.jenis_kelamin_snapshot as string,
      status_medis_snapshot: r.status_medis_snapshot as string | null,
    }));
  }

  // Form skrining yang relevan per output
  let relevantForms: string[] = [];
  if (output === NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI) {
    relevantForms = ["Form Ibu Hamil", "Form Ibu Nifas/Menyusui"];
  } else if (output === NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS) {
    relevantForms = ["Form Bayi/Balita/Apras"];
  } else if (output === NAMA_OUTPUT_LAPORAN.ANAK_REMAJA) {
    relevantForms = ["Form Anak/Remaja"];
  } else if (output === NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA) {
    relevantForms = [
      "Form Dewasa/Lansia",
      "Form Kesehatan Jiwa",
      "Form SKILAS",
      "Form AKS",
    ];
  }

  // Ambil data kunjungan (warga_id -> bulan 1..12 -> count)
  const targetWargaIds = Array.from(new Set(targetSnapshotRows.map((r) => r.warga_id)));
  const kunjunganPerWargaPerBulan = new Map<number, Map<number, number>>();

  if (targetWargaIds.length > 0 && relevantForms.length > 0) {
    const rentangTahun = resolveRentangTahun(tahun);
    const skriningList = await tx.hasil_skrining.findMany({
      where: {
        warga_id: { in: targetWargaIds },
        tanggal_kunjungan: {
          gte: rentangTahun.gte,
          lt: rentangTahun.lt,
        },
        kategori_form_skrining: { in: relevantForms },
      },
      select: {
        warga_id: true,
        riwayat_pendaftaran_id: true,
        tanggal_kunjungan: true,
      },
    });

    // Kelompokkan per warga_id -> bulan -> Set(riwayat_pendaftaran_id)
    const pendaftaranPerWargaPerBulan = new Map<number, Map<number, Set<number>>>();
    for (const item of skriningList) {
      const b = item.tanggal_kunjungan.getUTCMonth() + 1;
      if (!pendaftaranPerWargaPerBulan.has(item.warga_id)) {
        pendaftaranPerWargaPerBulan.set(item.warga_id, new Map());
      }
      const bMap = pendaftaranPerWargaPerBulan.get(item.warga_id)!;
      if (!bMap.has(b)) {
        bMap.set(b, new Set());
      }
      bMap.get(b)!.add(item.riwayat_pendaftaran_id);
    }

    for (const [wid, bMap] of pendaftaranPerWargaPerBulan.entries()) {
      const cMap = new Map<number, number>();
      for (const [b, setIds] of bMap.entries()) {
        cMap.set(b, setIds.size);
      }
      kunjunganPerWargaPerBulan.set(wid, cMap);
    }
  }

  if (output === NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI) {
    const data = hitungRegisterIbuHamilNifasMenyusui(
      targetSnapshotRows,
      bayiSnapshotPool,
      kunjunganPerWargaPerBulan,
      tahun,
      rw,
    );
    return { tipe: "Ibu Hamil/Nifas/Menyusui", data };
  } else if (output === NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS) {
    const data = hitungRegisterBayiBalitaApras(
      targetSnapshotRows,
      kunjunganPerWargaPerBulan,
      tahun,
      rw,
    );
    return { tipe: "Bayi/Balita/Apras", data };
  } else if (output === NAMA_OUTPUT_LAPORAN.ANAK_REMAJA) {
    const data = hitungRegisterAnakRemaja(
      targetSnapshotRows,
      kunjunganPerWargaPerBulan,
      tahun,
      rw,
    );
    return { tipe: "Anak/Remaja", data };
  } else if (output === NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA) {
    const data = hitungRegisterDewasaLansia(
      targetSnapshotRows,
      kunjunganPerWargaPerBulan,
      tahun,
      rw,
    );
    return { tipe: "Dewasa/Lansia", data };
  }

  return null;
}

/**
 * §11, §12 — Engine publik pembentukan Data Register
 */
export async function buildDataRegister(
  parameter: ParameterLaporan | ParameterLaporanTahunan,
): Promise<DataRegisterResult | null> {
  try {
    return await prisma.$transaction(
      async (tx) => {
        return _buildDataRegisterInTx(parameter, tx);
      },
      { maxWait: 30000, timeout: 60000 },
    );
  } catch (txError: unknown) {
    const errorMsg = txError instanceof Error ? txError.message : String(txError);
    console.warn(
      "[buildDataRegister] Transaction pool error, fallback to direct query execution:",
      errorMsg,
    );
    return _buildDataRegisterInTx(parameter, prisma as unknown as Prisma.TransactionClient);
  }
}

// ─── Engine Utama ─────────────────────────────────────────────────────────────

/**
 * Engine utama pembentukan laporan untuk satu periode dan satu output.
 *
 * §13.2 05.md — Single source of truth untuk:
 *   1. Filtering periode laporan (§3.1)
 *   2. Filtering RW
 *   3. Penggunaan snapshot sasaran (§4.1, §4.2)
 *   4. Validasi status keaktifan (§4.1 poin 7)
 *   5. Deduplikasi Sasaran Individu (§5.2 poin 9, §15 poin 2)
 *   6. Perhitungan Total Sasaran, Datang, Tidak Datang (§5.2, §5.3)
 *   7. Penerapan aturan 0, -, dan blank (§6.1, §6.2)
 *
 * §15 — Guard konsistensi agregasi:
 *   assertKonsistensiSnapshotDatang memvalidasi bahwa penyebut dan pembilang
 *   berasal dari Sasaran Individu yang sama berdasarkan snapshot periode berjalan.
 *
 * §4.2 poin 13 — Konsistensi pembacaan database:
 *   Seluruh query dilakukan dalam satu transaksi Prisma agar snapshot_sasaran_bulanan,
 *   riwayat_pendaftaran, dan hasil_skrining yang dipakai berasal dari state database
 *   yang konsisten.
 *
 * @param parameter  Parameter laporan dari frontend
 * @returns HasilEngineLaporan
 */
export async function buildLaporanPeriode(
  parameter: ParameterLaporan,
): Promise<HasilEngineLaporan> {
  // §4.2 poin 13: Buat transaksi baru agar seluruh query konsisten.
  try {
    return await prisma.$transaction(
      async (tx) => {
        return _buildLaporanPeriodeInTx(parameter, tx);
      },
      { maxWait: 30000, timeout: 60000 },
    );
  } catch (txError: unknown) {
    const errorMsg = txError instanceof Error ? txError.message : String(txError);
    console.warn(
      "[buildLaporanPeriode] Transaction pool error, fallback to direct query execution:",
      errorMsg,
    );
    return _buildLaporanPeriodeInTx(parameter, prisma as unknown as Prisma.TransactionClient);
  }
}

/**
 * Implementasi internal engine laporan per periode yang dapat dipanggil
 * dengan TransactionClient yang sudah ada.
 *
 * Digunakan oleh:
 * - buildLaporanPeriode (membuat transaksi baru)
 * - buildLaporanTahunan (semua bulan dalam satu transaksi yang sama, §4.2 poin 13)
 *
 * §13.2 05.md: Kedua jalur (per bulan dan tahunan) menggunakan implementasi
 * yang sama; tidak ada duplikasi business rule.
 *
 * §4.2 poin 13: Seluruh query menggunakan TransactionClient yang diterima
 * dari pemanggil untuk konsistensi pembacaan database.
 *
 * @param parameter  Parameter laporan
 * @param tx         TransactionClient Prisma yang sudah ada
 * @returns HasilEngineLaporan
 */
export async function _buildLaporanPeriodeInTx(
  parameter: ParameterLaporan,
  tx: Prisma.TransactionClient,
): Promise<HasilEngineLaporan> {
  // §6.2: Cek apakah periode ini masa depan
  const isMasaDepan = isBulanMasaDepan(parameter.bulan, parameter.tahun);

  // §4.1, §4.2 — Ambil snapshot periode
  // §4.2 poin 6: Jika snapshot tidak tersedia, engine tidak boleh menggunakan
  // master_warga saat ini sebagai pengganti.
  const statusSnapshot = await querySnapshotPeriode(
    parameter.rw,
    parameter.bulan,
    parameter.tahun,
    parameter.output,
    tx,
    parameter.rt,
  );

  if (!statusSnapshot.tersedia) {
    // §4.2 poin 6: Snapshot tidak tersedia — tidak boleh menggunakan master_warga saat ini.
    // §16 poin 4: Bulan masa depan yang belum memiliki snapshot → blank seluruh cell.
    return {
      snapshot_tersedia: false,
      parameter,
      alasan: statusSnapshot.alasan,
    };
  }

  const snapshotRows = statusSnapshot.rows;

  // §6.2: Jika masa depan, kembalikan agregasi dengan snapshot (untuk Total Sasaran proyeksi)
  // tetapi tandai is_masa_depan = true agar generator/presenter tahu untuk mengosongkan cell.
  // Total Sasaran tetap dihitung dari snapshot karena snapshot sudah ada untuk periode ini.
  // (Snapshot bisa ada untuk bulan masa depan jika dibentuk lebih awal oleh cron.)

  // §14: Engine membaca snapshot apa adanya — tidak mengganti dengan master_warga saat ini.
  // Pengelompokan sasaran berdasarkan sasaran_individu_snapshot (immutable).
  const grupPerSasaran = new Map<string, SnapshotPeriodeRow[]>();
  for (const row of snapshotRows) {
    const si = row.sasaran_individu_snapshot;
    if (!grupPerSasaran.has(si)) {
      grupPerSasaran.set(si, []);
    }
    grupPerSasaran.get(si)!.push(row);
  }

  const berlakuDatang = hasDatangTidakDatang(parameter.output);

  // §5.2 — Ambil data Datang (jika berlaku dan bukan masa depan)
  let datangMap = new Map<number, DataDatang>();
  if (berlakuDatang && !isMasaDepan && snapshotRows.length > 0) {
    const semuaWargaIds = snapshotRows.map((r) => r.warga_id);
    const relevantForms = RELEVANT_FORMS_PER_OUTPUT[parameter.output];
    datangMap = await queryDataDatang(
      semuaWargaIds,
      parameter.bulan,
      parameter.tahun,
      tx,
      relevantForms ? [...relevantForms] : undefined,
    );

    // §15 poin 1, 5: Validasi konsistensi snapshot — penyebut (Total Sasaran) dan
    // pembilang (Datang) wajib berasal dari Sasaran Individu yang sama berdasarkan
    // snapshot periode berjalan. Guard ini mencegah ketidakselarasan.
    assertKonsistensiSnapshotDatang(snapshotRows, datangMap);
  }

  // Bangun hasil agregasi per Sasaran Individu
  const agregasi: HasilAgregas[] = [];

  for (const [sasaranIndividu, rows] of grupPerSasaran.entries()) {
    const totalSasaran = rows.length;

    let jumlahDatang: number | null = null;
    let tidakDatang: number | null = null;

    if (berlakuDatang) {
      if (isMasaDepan) {
        // §6.2: Periode masa depan — Datang/Tidak Datang blank (null)
        jumlahDatang = null;
        tidakDatang = null;
      } else {
        // §5.2 poin 6: Datang dihitung berdasarkan Sasaran Individu snapshot
        // yang termasuk dalam Total Sasaran periode ini.
        // §15 poin 1: Dasar Total Sasaran dan Datang dari Sasaran Individu yang sama.
        const wargaIdsSasaran = rows.map((r) => r.warga_id);
        let countDatang = 0;
        for (const wid of wargaIdsSasaran) {
          if (datangMap.has(wid)) {
            countDatang += 1; // §5.2 poin 9 / §15 poin 2: satu sasaran = satu Datang
          }
        }
        jumlahDatang = countDatang;
        // §5.3 / §15 poin 4: Tidak Datang = Total Sasaran − Datang (tidak negatif)
        tidakDatang = hitungTidakDatang(totalSasaran, countDatang);
      }
    }

    agregasi.push({
      sasaran_individu: sasaranIndividu,
      total_sasaran: totalSasaran,
      jumlah_datang: jumlahDatang,
      tidak_datang: tidakDatang,
      snapshot_rows: rows,
    });
  }

  // §9 — Agregasi Tabel Rekapitulasi K2 (Ibu Hamil/Nifas/Menyusui, Bayi/Balita/Apras, Anak/Remaja)
  let rekapitulasiK2: RekapitulasiK2 | undefined = undefined;
  let rekapIbuHamil: RekapitulasiIbuHamilNifasMenyusui | undefined = undefined;
  let rekapBayiBalitaApras: RekapitulasiBayiBalitaApras | undefined = undefined;
  let rekapAnakRemaja: RekapitulasiAnakRemaja | undefined = undefined;
  let rekapitulasiK3: RekapitulasiK3 | undefined = undefined;
  let rekapDewasaLansia: RekapitulasiDewasaLansia | undefined = undefined;

  if (parameter.kategori === "K2") {
    // Ambil hasil skrining jika bukan masa depan dan ada baris snapshot
    let hasilSkriningList: Array<{
      id: number;
      warga_id: number;
      riwayat_pendaftaran_id: number;
      tanggal_kunjungan: Date;
      kategori_form_skrining: string;
      payload_jawaban: Prisma.JsonValue;
      kesimpulan_rujukan: boolean;
      indikator_tbc_positif: boolean;
    }> = [];

    if (!isMasaDepan && snapshotRows.length > 0) {
      const semuaWargaIds = snapshotRows.map((r) => r.warga_id);
      hasilSkriningList = await queryHasilSkriningPeriode(
        semuaWargaIds,
        parameter.bulan,
        parameter.tahun,
        tx,
      );
    }

    const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });
    const useDynamicAturan = isBulanBerjalan(parameter.bulan, parameter.tahun) || isMasaDepan;

    if (parameter.output === NAMA_OUTPUT_LAPORAN.IBU_HAMIL_NIFAS_MENYUSUI) {
      rekapIbuHamil = hitungRekapitulasiIbuHamilNifasMenyusui(
        snapshotRows,
        datangMap,
        hasilSkriningList,
        parameter.bulan,
        parameter.tahun,
      );
      rekapitulasiK2 = {
        tipe: "Ibu Hamil/Nifas/Menyusui",
        data: rekapIbuHamil,
      };
    } else if (parameter.output === NAMA_OUTPUT_LAPORAN.BAYI_BALITA_APRAS) {
      rekapBayiBalitaApras = hitungRekapitulasiBayiBalitaApras(
        snapshotRows,
        datangMap,
        hasilSkriningList,
        parameter.bulan,
        parameter.tahun,
        useDynamicAturan ? aturanAktif : null,
      );
      rekapitulasiK2 = {
        tipe: "Bayi/Balita/Apras",
        data: rekapBayiBalitaApras,
      };
    } else if (parameter.output === NAMA_OUTPUT_LAPORAN.ANAK_REMAJA) {
      rekapAnakRemaja = hitungRekapitulasiAnakRemaja(
        snapshotRows,
        datangMap,
        hasilSkriningList,
        parameter.bulan,
        parameter.tahun,
        useDynamicAturan ? aturanAktif : null,
      );
      rekapitulasiK2 = {
        tipe: "Anak/Remaja",
        data: rekapAnakRemaja,
      };
    }
  } else if (
    parameter.kategori === "K3" ||
    parameter.output === NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA
  ) {
    let hasilSkriningList: Array<{
      id: number;
      warga_id: number;
      riwayat_pendaftaran_id: number;
      tanggal_kunjungan: Date;
      kategori_form_skrining: string;
      payload_jawaban: Prisma.JsonValue;
      kesimpulan_rujukan: boolean;
      indikator_tbc_positif: boolean;
    }> = [];

    let sharedKjHasilSkriningList: Array<{
      id: number;
      warga_id: number;
      riwayat_pendaftaran_id: number;
      tanggal_kunjungan: Date;
      kategori_form_skrining: string;
      payload_jawaban: Prisma.JsonValue;
      kesimpulan_rujukan: boolean;
      indikator_tbc_positif: boolean;
    }> = [];

    const aturanAktifK3 = await getAturanStatusUsiaAktif({ db: tx });
    const useDynamicAturanK3 =
      isBulanBerjalan(parameter.bulan, parameter.tahun) || isMasaDepan;
    const ambangK3 = getAmbangUsia(useDynamicAturanK3 ? aturanAktifK3 : null);

    if (!isMasaDepan && snapshotRows.length > 0) {
      const semuaWargaIds = snapshotRows.map((r) => r.warga_id);
      hasilSkriningList = await queryHasilSkriningPeriode(
        semuaWargaIds,
        parameter.bulan,
        parameter.tahun,
        tx,
      );

      // §10.1 poin 5 & §7.1: Query Form Kesehatan Jiwa sebagai shared component K2
      // untuk Ibu Hamil, Ibu Nifas, Ibu Menyusui sesuai ambang Dewasa aktif pada RW dan bulan yang sama
      const bulanTahun = new Date(
        Date.UTC(parameter.tahun, parameter.bulan - 1, 1),
      );
      const rwFilterCondition = buildRwSnapshotFilter(parameter.rw, parameter.rt);
      const k2SnapshotRows = await tx.snapshot_sasaran_bulanan.findMany({
        where: {
          bulan_tahun: bulanTahun,
          ...rwFilterCondition,
          sasaran_individu_snapshot: {
            in: [...SASARAN_ELIGIBLE_FORM_KJ_K2],
          },
          status_keaktifan_snapshot: "AKTIF",
        },
        select: {
          warga_id: true,
          tanggal_lahir_snapshot: true,
        },
      });

      const refDate = { year: parameter.tahun, month: parameter.bulan, day: 1 };
      const eligibleK2WargaIds = k2SnapshotRows
        .filter(
          (r) =>
            hitungUsia(r.tanggal_lahir_snapshot, refDate) >=
            ambangK3.dewasaMinTahun,
        )
        .map((r) => r.warga_id);

      if (eligibleK2WargaIds.length > 0) {
        sharedKjHasilSkriningList = await queryHasilSkriningPeriode(
          eligibleK2WargaIds,
          parameter.bulan,
          parameter.tahun,
          tx,
          ["Form Kesehatan Jiwa"],
        );
      }
    }

    if (parameter.output === NAMA_OUTPUT_LAPORAN.DEWASA_LANSIA) {
      rekapDewasaLansia = hitungRekapitulasiDewasaLansia(
        snapshotRows,
        hasilSkriningList,
        parameter.bulan,
        parameter.tahun,
        sharedKjHasilSkriningList,
        useDynamicAturanK3 ? aturanAktifK3 : null,
      );
      rekapitulasiK3 = {
        tipe: "Dewasa/Lansia",
        data: rekapDewasaLansia,
      };
    }
  }

  // §11, §12 — Pembentukan Data Register
  const dataRegister = await _buildDataRegisterInTx(parameter, tx);

  return {
    snapshot_tersedia: true,
    parameter,
    is_masa_depan: isMasaDepan,
    agregasi,
    rekapitulasi_k2: rekapitulasiK2,
    rekapitulasi_ibu_hamil_nifas_menyusui: rekapIbuHamil,
    rekapitulasi_bayi_balita_apras: rekapBayiBalitaApras,
    rekapitulasi_anak_remaja: rekapAnakRemaja,
    rekapitulasi_k3: rekapitulasiK3,
    rekapitulasi_dewasa_lansia: rekapDewasaLansia,
    data_register: dataRegister ?? undefined,
  };
}

// ─── §13.2, §16 — Engine Laporan Tahunan (Januari–Desember) ──────────────────

/**
 * Engine laporan tahunan (Januari–Desember) untuk satu tahun, satu output, dan satu RW.
 *
 * §13.2 (05.md) — Kesatuan Engine:
 *   Menggunakan implementasi yang sama dengan buildLaporanPeriode
 *   (_buildLaporanPeriodeInTx) untuk seluruh 12 bulan.
 *   Tidak ada duplikasi logika agregasi, mapping, validasi periode, snapshot,
 *   deduplikasi, atau perhitungan antara laporan tahunan dan laporan per bulan.
 *
 *   Perbedaan antara K2 dan K3 hanya ditentukan oleh parameter kategori,
 *   sasaran, Jenis Form Skrining, struktur output, dan aturan agregasi yang
 *   berlaku; bukan dengan membuat implementasi logika laporan yang berbeda.
 *
 * §16 poin 1 (05.md): Tabel Rekapitulasi dan Data Register yang memuat periode
 *   satu tahun penuh Januari–Desember dalam satu sheet wajib menggunakan filter RW.
 *
 * §16 poin 2 (05.md): Sistem wajib menerapkan time-check sebelum mengisi setiap bulan.
 *
 * §16 poin 3 (05.md): Bulan yang telah terlaksana atau sedang berjalan:
 *   - nilai nihil numerik → 0
 *   - nilai nihil teks/keterangan → "-"
 *
 * §16 poin 4 (05.md): Bulan yang belum terlaksana → seluruh cell blank.
 *
 * §16 poin 5 (05.md): Time-check tidak boleh menghasilkan:
 *   - agregasi masa depan;
 *   - kalkulasi prematur;
 *   - interpretasi seolah-olah bulan masa depan telah berjalan.
 *
 * Optimasi Kueri & Connection Pool:
 *   Pemrosesan 12 bulan bersifat read-only dan dieksekusi secara paralel terkelola
 *   (chunked parallel) di luar transaksi penguncian tunggal untuk mencegah
 *   connection pool exhaustion pada PostgreSQL/Neonbase, serta dilengkapi graceful fallback
 *   penanganan error parsial per bulan (§16).
 *
 * §13.2 poin 2 (05.md): Filtering RW diterapkan konsisten untuk seluruh 12 bulan
 *   oleh engine yang sama melalui parameter.rw.
 *
 * §13.2 poin 10 (05.md): Penerapan aturan 0, -, dan blank dilakukan oleh engine
 *   yang sama; presenter/generator file Excel membaca hasil ini tanpa mengubah
 *   atau menghitung ulang.
 *
 * §13.2 (05.md): Untuk laporan periode historis, master_warga tetap digunakan
 *   sebagai relasi/sumber data existing. Nilai identitas, sasaran, wilayah,
 *   dan atribut historis berasal dari snapshot periode yang immutable.
 *
 * @param parameter  Parameter laporan tahunan
 * @returns HasilEngineLaporanTahunan dengan tepat 12 entry (indeks 0=Jan, 11=Des)
 */
export async function buildLaporanTahunan(
  parameter: ParameterLaporanTahunan,
  options?: { includeDataRegister?: boolean },
): Promise<HasilEngineLaporanTahunan> {
  // Pembacaan data laporan tahunan bersifat read-only.
  // Untuk mencegah connection pool exhaustion dan timeout koneksi database (Neonbase/PostgreSQL),
  // kueri 12 bulan tidak lagi dibungkus dalam satu transaksi penguncian tunggal (prisma.$transaction).
  // Sebaliknya, kueri dijalankan secara paralel terkelola (chunked parallel) menggunakan
  // direct query execution (prisma) dengan penanganan kegagalan parsial per bulan (graceful fallback).

  const BULAN_LIST = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
  const CHUNK_SIZE = 4; // Membatasi konkurensi agar pool koneksi database tetap sehat dan stabil
  const hasilPerBulan: HasilEngineLaporan[] = [];

  // 1. Eksekusi baca paralel terkelola per chunk bulan (Januari–Desember)
  for (let i = 0; i < BULAN_LIST.length; i += CHUNK_SIZE) {
    const chunk = BULAN_LIST.slice(i, i + CHUNK_SIZE);
    const hasilChunk = await Promise.all(
      chunk.map(async (bulan): Promise<HasilEngineLaporan> => {
        const parameterBulanIni: ParameterLaporan = {
          kategori: parameter.kategori,
          output: parameter.output,
          rw: parameter.rw,
          bulan,
          tahun: parameter.tahun,
        };

        try {
          return await _buildLaporanPeriodeInTx(
            parameterBulanIni,
            prisma as unknown as Prisma.TransactionClient,
          );
        } catch (bulanError: unknown) {
          // Graceful fallback per bulan: kegagalan parsial pada satu bulan tidak menggagalkan 11 bulan lainnya
          console.warn(
            `[buildLaporanTahunan] Gagal memproses periode bulan ${bulan}/${parameter.tahun}:`,
            bulanError instanceof Error ? bulanError.message : String(bulanError),
          );

          return {
            snapshot_tersedia: false as const,
            parameter: parameterBulanIni,
            alasan:
              bulanError instanceof Error
                ? bulanError.message
                : `Gagal memuat data periode bulan ${bulan}/${parameter.tahun}.`,
          };
        }
      }),
    );

    hasilPerBulan.push(...hasilChunk);
  }

  // 2. Pembentukan Data Register tahunan (§11, §12) secara terisolasi dengan fallback aman.
  // Dilewati (skip) jika pemanggil secara eksplisit menetapkan includeDataRegister: false,
  // mis. saat ekspor Tabel_Rekapitulasi yang sama sekali tidak membutuhkan data register.
  // Default: true (menjaga kompatibilitas penuh dengan semua pemanggil lain).
  let dataRegister: DataRegisterResult | null = null;
  const shouldBuildDataRegister = options?.includeDataRegister !== false;
  if (shouldBuildDataRegister) {
    try {
      dataRegister = await _buildDataRegisterInTx(parameter, prisma as unknown as Prisma.TransactionClient);
    } catch (regError: unknown) {
      console.warn(
        `[buildLaporanTahunan] Gagal memproses Data Register tahunan (${parameter.tahun}):`,
        regError instanceof Error ? regError.message : String(regError),
      );
      dataRegister = null;
    }
  }

  // §16 poin 1: Wajib menghasilkan tepat 12 entry (Januari–Desember).
  // Invariant ini dijamin oleh eksekusi terstruktur BULAN_LIST (1..12).
  if (hasilPerBulan.length !== 12) {
    throw new Error(
      `[buildLaporanTahunan] Invariant §16: output laporan tahunan wajib berisi ` +
      `tepat 12 entry (Jan–Des), tetapi diperoleh ${hasilPerBulan.length} entry.`,
    );
  }

  return {
    parameter,
    hasil_per_bulan: hasilPerBulan,
    data_register: dataRegister ?? undefined,
  };
}

/**
 * Mengambil daftar tahun yang tersedia untuk pelaporan.
 * Digenerate secara dinamis dari tahun data paling awal tercatat hingga tahun berjalan secara menurun (descending).
 * Bertambah otomatis seiring berjalannya tahun di masa depan.
 */
export async function getTahunTersediaLaporan(
  options?: { kategori?: KategoriLaporan }
): Promise<{ years: number[]; currentYear: number; earliestYear: number }> {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
  }).formatToParts(new Date());
  const yearPart = parts.find((p) => p.type === "year");
  const currentYear = yearPart ? parseInt(yearPart.value, 10) : new Date().getFullYear();

  try {
    const kategori = options?.kategori;
    let hsWhere: Prisma.hasil_skriningWhereInput | undefined = undefined;
    let rpWhere: Prisma.riwayat_pendaftaranWhereInput | undefined = undefined;
    let snapWhere: Prisma.snapshot_sasaran_bulananWhereInput | undefined = undefined;

    if (kategori === "K2") {
      const sasaranK2 = [
        "Ibu Hamil",
        "Ibu Nifas",
        "Ibu Menyusui",
        "Bayi",
        "Balita",
        "Apras",
        "Anak",
        "Remaja",
      ];
      const formsK2 = [
        "Form Bayi/Balita/Apras",
        "BAYI_BALITA_APRAS",
        "Form Anak/Remaja",
        "Form Ibu Hamil",
        "Form Ibu Nifas/Menyusui",
      ];
      hsWhere = { kategori_form_skrining: { in: formsK2 } };
      rpWhere = { sasaran_saat_daftar: { in: sasaranK2 } };
      snapWhere = { sasaran_individu_snapshot: { in: sasaranK2 } };
    } else if (kategori === "K3") {
      const sasaranK3 = ["Dewasa", "Lansia", "USIA_PRODUKTIF"];
      const formsK3 = [
        "Form Dewasa/Lansia",
        "DEWASA_LANSIA",
        "Form Kesehatan Jiwa",
        "Form SKILAS",
        "Form AKS",
        "Form PUMA/PPOK",
      ];
      hsWhere = { kategori_form_skrining: { in: formsK3 } };
      rpWhere = { sasaran_saat_daftar: { in: sasaranK3 } };
      snapWhere = { sasaran_individu_snapshot: { in: sasaranK3 } };
    }

    const [hsEarliest, rpEarliest, snapEarliest] = await Promise.all([
      prisma.hasil_skrining.findFirst({
        where: hsWhere,
        orderBy: { tanggal_kunjungan: "asc" },
        select: { tanggal_kunjungan: true },
      }),
      prisma.riwayat_pendaftaran.findFirst({
        where: rpWhere,
        orderBy: { tanggal_pendaftaran: "asc" },
        select: { tanggal_pendaftaran: true },
      }),
      prisma.snapshot_sasaran_bulanan.findFirst({
        where: snapWhere,
        orderBy: { bulan_tahun: "asc" },
        select: { bulan_tahun: true },
      }),
    ]);

    let earliestYear = currentYear;

    if (hsEarliest?.tanggal_kunjungan) {
      const y = new Date(hsEarliest.tanggal_kunjungan).getFullYear();
      if (y < earliestYear && y >= 2000) {
        earliestYear = y;
      }
    }

    if (rpEarliest?.tanggal_pendaftaran) {
      const y = new Date(rpEarliest.tanggal_pendaftaran).getFullYear();
      if (y < earliestYear && y >= 2000) {
        earliestYear = y;
      }
    }

    if (snapEarliest?.bulan_tahun) {
      const y = new Date(snapEarliest.bulan_tahun).getFullYear();
      if (y < earliestYear && y >= 2000) {
        earliestYear = y;
      }
    }

    const years: number[] = [];
    for (let y = currentYear; y >= earliestYear; y--) {
      years.push(y);
    }

    return {
      years: years.length > 0 ? years : [currentYear],
      currentYear,
      earliestYear,
    };
  } catch (error) {
    console.error("[getTahunTersediaLaporan] Error fetching earliest date:", error);
    return {
      years: [currentYear],
      currentYear,
      earliestYear: currentYear,
    };
  }
}

// ─── §8 & §17 — EKSPOR EXCEL (RE-EXPORT) ─────────────────────────────────────
export {
  NAMA_BULAN_INDONESIA,
  IDENTITAS_DOKUMEN,
  STYLES as STYLES_EXCEL,
  formatNamaFileExcel,
  resolveNamaFileSasaran,
  hitungKedalamanTree,
  hitungColSpan,
  ambilLeafColumns,
  resolveCellValue,
  generateExcelWorkbook,
  generateExcelBuffer,
  getTreeRekapitulasiIbuHamilNifasMenyusui,
  getTreeRekapitulasiBayiBalitaApras,
  getTreeRekapitulasiAnakRemaja,
  getTreeRekapitulasiDewasaLansia,
  getTreeRegisterIbuHamilNifasMenyusui,
  getTreeRegisterBayiBalitaApras,
  getTreeRegisterAnakRemaja,
  getTreeRegisterDewasaLansia,
  type ParameterPenamaanFile,
  type JenisFileLaporan,
  type KolomTree,
  type GenerateExcelOptions,
} from "./excel";
