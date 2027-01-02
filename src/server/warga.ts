/**
 * Business Logic Layer — master_warga
 * server-only: import ini tidak boleh digunakan pada client components.
 *
 * Mengimplementasikan:
 *   - createWarga: create warga + auto-generate NIK Sementara (§1.2)
 *   - updateWarga: update data warga, validasi keunikan NIK baru (§1.2)
 *   - updateStatusMedis: update status medis + superRefine backend (§1.17)
 *   - updateStatusKeaktifan:
 *       → Meninggal: reset status_medis → null, isi tanggal_meninggal (§1.19)
 *       → Aktif (dari Pindah): reset tanggal_meninggal → null,
 *         pertahankan status_medis, recalculate sasaran_individu (§1.18)
 *   - getWargaById / listWarga: inject derived attributes (§1.6, §1.7, §1.16)
 *
 * Derived attributes (usia, usia_bulan, sasaran_individu) TIDAK disimpan
 * sebagai kolom fisik; dihitung secara virtual via usia.ts (§1.6.1).
 */

import "server-only";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { clearBerandaStatsCache } from "@/server/beranda";
import ExcelJS from "exceljs";
import { generateNikSementara } from "@/lib/nik-sementara";
import {
  hitungDerivedWarga,
  hitungUsia,
  hitungUsiaBulan,
  hitungStatusUsia,
  hitungSasaranIndividu,
  getRefDate,
} from "@/lib/usia";
import type { StatusUsia } from "@/lib/skrining";
import {
  createWargaSchema,
  updateWargaSchema,
  createStatusMedisRefinedSchema,
  createStatusKeaktifanRefinedSchema,
  PESAN_NIK_SUDAH_TERDAFTAR,
  MAX_IMPORT_DATA_ROWS,
  MAX_IMPORT_FILE_SIZE_BYTES,
  IMPORT_WARGA_EXPECTED_HEADERS,
  importWargaRowSchema,
  isValidCalendarDate,
  type CreateWargaInput,
  type UpdateWargaInput,
  type UpdateStatusMedisInput,
  type UpdateStatusKeaktifanInput,
  type ImportWargaRowInput,
  type ImportWargaErrorDetail,
  type ImportWargaPreviewRow,
  type ImportWargaValidationResult,
} from "@/lib/validations/warga";
import {
  buatSnapshotWarga,
  sinkronkanSnapshotStatusMedisWarga,
} from "@/server/snapshot";
import { dispatchWebPushBidan, kirimNotifikasiBidan } from "@/server/notifikasi";
import { recordLogAktivitas } from "@/server/log-aktivitas";
import { getOperationalDate } from "@/server/queue";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { getAmbangUsia, type AturanStatusUsiaItem } from "@/lib/status-usia-config";
import {
  DURASI_HAMIL_HARI,
  DURASI_NIFAS_HARI,
  MENYUSUI_LANJUTAN_BULAN,
  addCalendarDays,
  addCalendarMonths,
  dbDateToYmd,
  enrichRiwayatStatusMedisEpisodes,
  getTodayJakartaYmd,
  hitungPeriodeStatusAktif,
  normalizeStatusMedisLabel,
  ymdToDbDate,
  type EnrichedRiwayatStatusMedisItem,
  type RiwayatStatusMedisRawInput,
  type SiklusReproduksiPeriodeInput,
  type StatusMedisPeriodeSummary,
  type SumberTanggalKode,
} from "@/lib/status-medis-periode";
import {
  assertRtRwSelectable,
  buildExactRtRwFieldFilter,
  getWilayahOptions,
} from "@/server/wilayah";
import { parseRtRwParts } from "@/lib/wilayah-config";
import {
  type Prisma,
  type jenis_kelamin,
  type status_keluarga,
  type status_pernikahan,
  type status_medis,
  type status_keaktifan_warga,
  type domisili,
  type status_antrean,
} from "@prisma/client";

// ─── Types ────────────────────────────────────────────────────────────────────

/** Tepat 10 Card View Sasaran Individu (§1.2, §3.1). */
export interface JumlahSasaranIndividu {
  Bayi: number;
  Balita: number;
  Apras: number;
  Anak: number;
  Remaja: number;
  Dewasa: number;
  Lansia: number;
  "Ibu Hamil": number;
  "Ibu Nifas": number;
  "Ibu Menyusui": number;
}

export interface FilterJumlahSasaran {
  rw?: string;
  rt?: string;
  domisili?: string;
  status_keaktifan_warga?: string;
}

export interface HasilJumlahSasaranIndividu {
  counts: JumlahSasaranIndividu;
  total: number;
  timestamp: string;
  version: number;
}

/** Row dari master_warga dengan derived attributes yang telah dihitung. */
export interface WargaWithDerived {
  id: number;
  nik: string;
  nama: string;
  jenis_kelamin: string;
  tanggal_lahir: Date;
  no_kk: string;
  status_keluarga: string;
  status_pernikahan: string;
  nama_pasangan: string | null;
  nama_ayah: string | null;
  nama_ibu: string | null;
  rt_rw: string;
  domisili: string;
  alamat: string | null;
  no_hp: string | null;
  status_medis: string | null;
  status_keaktifan_warga: string;
  tanggal_meninggal: Date | null;
  created_at: Date;
  updated_at: Date | null;
  // Derived attributes (tidak ada di database)
  usia: number;
  usia_bulan: number;
  sasaran_individu: string;
  /** True jika nik dimulai dengan "99" — indikator NIK Sementara (§1.2). */
  is_nik_sementara: boolean;
}

/** Filter untuk listWarga. */
export interface ListWargaFilter {
  rt_rw?: string;
  rw?: string;
  rt?: string;
  domisili?: string;
  jenis_kelamin?: string;
  status_keaktifan_warga?: string;
  sasaran_individu?: string;
  nama?: string;
  query?: string;
  searchNamaNikOnly?: boolean;
  sort?: "a-z" | "z-a" | "baru-lama" | "lama-baru" | string;
  limit?: number;
  offset?: number;
}

export interface PaginatedWargaResult {
  warga: WargaWithDerived[];
  total: number;
  hasMore: boolean;
  version: number;
}

export const ACTIVE_QUEUE_STATUSES_FOR_STATUS_MEDIS_LOCK = [
  "MENUNGGU",
  "DIPANGGIL",
  "SEDANG_DIPERIKSA",
  "DILEWATI",
] as const;

export type StatusMedisDisabledReason =
  | "Status Meninggal"
  | "Status Pindah"
  | `Usia < ${number} thn`
  | `Lansia ≥ ${number} thn`
  | "Dalam Antrean";

export type StatusMedisActorModule = "Bidan" | "Meja Pendaftaran";

export interface UpdateStatusMedisOptions {
  actorModule?: StatusMedisActorModule;
  namaAktorSnapshot?: string;
}

export interface StatusMedisWargaItem extends WargaWithDerived {
  status_usia: StatusUsia;
  sedang_dalam_antrean: boolean;
  status_antrean_hari_ini: string | null;
  status_medis_disabled_reason: StatusMedisDisabledReason | null;
  periode_status: StatusMedisPeriodeSummary | null;
}

export interface PaginatedStatusMedisResult {
  warga: StatusMedisWargaItem[];
  total: number;
  hasMore: boolean;
  version: number;
  aturan_status_usia?: AturanStatusUsiaItem[];
}

export type RiwayatStatusMedisItem = EnrichedRiwayatStatusMedisItem;

// ─── Enum Mappers ─────────────────────────────────────────────────────────────

const toPrismaJenisKelamin: Record<string, jenis_kelamin> = {
  "Laki-laki": "LAKI_LAKI" as jenis_kelamin,
  "Laki-Laki": "LAKI_LAKI" as jenis_kelamin,
  "Perempuan": "PEREMPUAN" as jenis_kelamin,
  "LAKI_LAKI": "LAKI_LAKI" as jenis_kelamin,
  "PEREMPUAN": "PEREMPUAN" as jenis_kelamin,
};

const fromPrismaJenisKelamin: Record<string, string> = {
  LAKI_LAKI: "Laki-laki",
  PEREMPUAN: "Perempuan",
  "Laki-laki": "Laki-laki",
  "Laki-Laki": "Laki-laki",
  "Perempuan": "Perempuan",
};

const toPrismaStatusKeluarga: Record<string, status_keluarga> = {
  "Kepala Keluarga": "KEPALA_KELUARGA" as status_keluarga,
  "Istri": "ISTRI" as status_keluarga,
  "Anak": "ANAK" as status_keluarga,
  "Lainnya": "LAINNYA" as status_keluarga,
  "KEPALA_KELUARGA": "KEPALA_KELUARGA" as status_keluarga,
  "ISTRI": "ISTRI" as status_keluarga,
  "ANAK": "ANAK" as status_keluarga,
  "LAINNYA": "LAINNYA" as status_keluarga,
};

const fromPrismaStatusKeluarga: Record<string, string> = {
  KEPALA_KELUARGA: "Kepala Keluarga",
  ISTRI: "Istri",
  ANAK: "Anak",
  LAINNYA: "Lainnya",
  "Kepala Keluarga": "Kepala Keluarga",
  "Istri": "Istri",
  "Anak": "Anak",
  "Lainnya": "Lainnya",
};

const toPrismaStatusPernikahan: Record<string, status_pernikahan> = {
  "Belum Kawin": "BELUM_KAWIN" as status_pernikahan,
  "Kawin": "KAWIN" as status_pernikahan,
  "Cerai Hidup": "CERAI_HIDUP" as status_pernikahan,
  "Cerai Mati": "CERAI_MATI" as status_pernikahan,
  "BELUM_KAWIN": "BELUM_KAWIN" as status_pernikahan,
  "KAWIN": "KAWIN" as status_pernikahan,
  "CERAI_HIDUP": "CERAI_HIDUP" as status_pernikahan,
  "CERAI_MATI": "CERAI_MATI" as status_pernikahan,
};

const fromPrismaStatusPernikahan: Record<string, string> = {
  BELUM_KAWIN: "Belum Kawin",
  KAWIN: "Kawin",
  CERAI_HIDUP: "Cerai Hidup",
  CERAI_MATI: "Cerai Mati",
};

const toPrismaStatusMedis: Record<string, status_medis> = {
  "Ibu Hamil": "IBU_HAMIL" as status_medis,
  "Ibu Nifas": "IBU_NIFAS" as status_medis,
  "Ibu Menyusui": "IBU_MENYUSUI" as status_medis,
  "IBU_HAMIL": "IBU_HAMIL" as status_medis,
  "IBU_NIFAS": "IBU_NIFAS" as status_medis,
  "IBU_MENYUSUI": "IBU_MENYUSUI" as status_medis,
};

const fromPrismaStatusMedis: Record<string, string> = {
  IBU_HAMIL: "Ibu Hamil",
  IBU_NIFAS: "Ibu Nifas",
  IBU_MENYUSUI: "Ibu Menyusui",
};

const toPrismaStatusKeaktifan: Record<string, status_keaktifan_warga> = {
  "Aktif": "AKTIF" as status_keaktifan_warga,
  "Pindah": "PINDAH" as status_keaktifan_warga,
  "Meninggal": "MENINGGAL" as status_keaktifan_warga,
  "AKTIF": "AKTIF" as status_keaktifan_warga,
  "PINDAH": "PINDAH" as status_keaktifan_warga,
  "MENINGGAL": "MENINGGAL" as status_keaktifan_warga,
};

const toPrismaDomisili: Record<string, domisili> = {
  "Warga Asli": "WARGA_ASLI" as domisili,
  "Warga Luar": "WARGA_LUAR" as domisili,
  "WARGA_ASLI": "WARGA_ASLI" as domisili,
  "WARGA_LUAR": "WARGA_LUAR" as domisili,
};

const fromPrismaDomisili: Record<string, string> = {
  WARGA_ASLI: "Warga Asli",
  WARGA_LUAR: "Warga Luar",
  "Warga Asli": "Warga Asli",
  "Warga Luar": "Warga Luar",
};

// ─── Helpers ──────────────────────────────────────────────────────────────────

// ─── Sasaran Aggregation & Paginated IDs In-Memory Cache ─────────────────────
interface SasaranCacheEntry {
  data: HasilJumlahSasaranIndividu;
  expiresAt: number;
}

interface FilteredIdsCacheEntry {
  ids: number[];
  expiresAt: number;
}

const SASARAN_CACHE_TTL_MS = 15000; // 15 detik TTL untuk kalkulasi agregasi sasaran
const sasaranCountCache = new Map<string, SasaranCacheEntry>();
const filteredIdsCache = new Map<string, FilteredIdsCacheEntry>();

/**
 * Mengosongkan cache agregasi sasaran dan cache ID terpaginasi saat terjadi
 * perubahan data warga (tambah, edit, ubah status medis/keaktifan, import).
 */
export function invalidateSasaranCache(): void {
  sasaranCountCache.clear();
  filteredIdsCache.clear();
  clearBerandaStatsCache();
  try {
    revalidatePath("/");
  } catch (err) {
    console.warn("revalidatePath skipped in current context:", err);
  }
}

/**
 * Menyisipkan derived attributes ke dalam raw row dari database.
 * Mendukung opsional cachedRefDate untuk menghindari pemanggilan berulang
 * Intl.DateTimeFormat pada kalkulasi massal (ribuan warga).
 */
function aturanFingerprint(aturan?: readonly AturanStatusUsiaItem[] | null): string {
  if (!aturan || aturan.length === 0) return "default";
  return aturan.map((r) => `${r.kode}:${r.batas_bawah}-${r.batas_atas ?? "inf"}`).join(",");
}

function withDerived(
  row: Awaited<ReturnType<typeof prisma.master_warga.findUniqueOrThrow>>,
  cachedRefDate?: unknown,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): WargaWithDerived {
  const jenisKelaminLabel = fromPrismaJenisKelamin[row.jenis_kelamin] ?? (row.jenis_kelamin as string);
  const statusMedisLabel = row.status_medis ? (fromPrismaStatusMedis[row.status_medis] ?? (row.status_medis as string)) : null;
  const statusKeluargaLabel = fromPrismaStatusKeluarga[row.status_keluarga] ?? (row.status_keluarga as string);
  const statusPernikahanLabel = fromPrismaStatusPernikahan[row.status_pernikahan] ?? (row.status_pernikahan as string);
  const domisiliLabel = fromPrismaDomisili[row.domisili] ?? (row.domisili as string) ?? "Warga Asli";

  const validCachedRef =
    cachedRefDate &&
      typeof cachedRefDate === "object" &&
      "year" in cachedRefDate
      ? (cachedRefDate as { year: number; month: number; day: number })
      : undefined;

  const refDate = row.tanggal_meninggal
    ? getRefDate(row.tanggal_meninggal)
    : (validCachedRef ?? getRefDate(null));

  const usia = hitungUsia(row.tanggal_lahir, refDate);
  const usia_bulan = hitungUsiaBulan(row.tanggal_lahir, refDate);
  const sasaran_individu = hitungSasaranIndividu(
    usia_bulan,
    usia,
    statusMedisLabel,
    jenisKelaminLabel,
    aturan,
  );

  return {
    ...row,
    jenis_kelamin: jenisKelaminLabel,
    status_keluarga: statusKeluargaLabel,
    status_pernikahan: statusPernikahanLabel,
    domisili: domisiliLabel,
    status_medis: statusMedisLabel,
    status_keaktifan_warga: row.status_keaktifan_warga === "MENINGGAL" ? "Meninggal" : row.status_keaktifan_warga === "PINDAH" ? "Pindah" : "Aktif",
    usia,
    usia_bulan,
    sasaran_individu,
    is_nik_sementara: row.nik.startsWith("99"),
  };
}

// ─── Create Warga ─────────────────────────────────────────────────────────────

/**
 * Membuat warga baru.
 *
 * Jika `payload.nik` tidak disertakan → auto-generate NIK Sementara (§1.2).
 * Seluruh proses berada dalam Atomic Transaction.
 *
 * @throws ZodError jika payload tidak valid.
 * @throws Error jika NIK Sementara tidak dapat di-generate (sequence habis).
 */
const MAX_FILTERED_IDS_CACHE_ENTRIES = 100;

function maskNikForLog(nik: string): string {
  if (!nik || nik.length < 4) return "****";
  return `${nik.slice(0, 4)}${"*".repeat(Math.max(4, nik.length - 4))}`;
}

function setFilteredIdsCache(key: string, ids: number[]): void {
  const now = Date.now();
  if (filteredIdsCache.has(key)) {
    filteredIdsCache.delete(key);
  }
  // Eviksi entri kedaluwarsa terlebih dahulu bila kapasitas penuh
  if (filteredIdsCache.size >= MAX_FILTERED_IDS_CACHE_ENTRIES) {
    for (const [k, entry] of filteredIdsCache.entries()) {
      if (entry.expiresAt <= now) {
        filteredIdsCache.delete(k);
      }
    }
  }
  while (filteredIdsCache.size >= MAX_FILTERED_IDS_CACHE_ENTRIES) {
    const oldestKey = filteredIdsCache.keys().next().value;
    if (oldestKey === undefined) break;
    filteredIdsCache.delete(oldestKey);
  }
  filteredIdsCache.set(key, {
    ids,
    expiresAt: now + SASARAN_CACHE_TTL_MS,
  });
}

function inspectXlsxZipSafety(
  buffer: Buffer,
): { ok: true } | { ok: false; message: string } {
  const MAX_ZIP_ENTRIES = 200;
  const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024; // 50 MB
  const MAX_COMPRESSION_RATIO = 100;

  if (buffer.length < 22) {
    return { ok: false, message: "File Excel tidak valid atau rusak." };
  }
  // Must start with ZIP local file header PK\x03\x04
  if (
    buffer[0] !== 0x50 ||
    buffer[1] !== 0x4b ||
    buffer[2] !== 0x03 ||
    buffer[3] !== 0x04
  ) {
    return {
      ok: false,
      message: "Isi berkas bukan arsip .xlsx (ZIP) yang valid.",
    };
  }

  // Locate End of Central Directory (EOCD) signature 0x06054b50 from the tail
  const maxCommentLen = Math.min(buffer.length - 22, 65535);
  let eocdOffset = -1;
  for (let i = buffer.length - 22; i >= buffer.length - 22 - maxCommentLen; i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    return {
      ok: false,
      message: "Struktur berkas .xlsx tidak valid atau rusak.",
    };
  }

  const totalEntries = buffer.readUInt16LE(eocdOffset + 10);
  const cdSize = buffer.readUInt32LE(eocdOffset + 12);
  const cdOffset = buffer.readUInt32LE(eocdOffset + 16);

  if (totalEntries === 0xffff || cdOffset === 0xffffffff || cdSize === 0xffffffff) {
    return {
      ok: false,
      message: "Berkas .xlsx menggunakan format arsip yang tidak didukung.",
    };
  }
  if (totalEntries > MAX_ZIP_ENTRIES) {
    return {
      ok: false,
      message: "Berkas .xlsx memiliki terlalu banyak komponen internal.",
    };
  }
  if (cdOffset + cdSize > buffer.length) {
    return {
      ok: false,
      message: "Struktur direktori berkas .xlsx tidak valid.",
    };
  }

  let offset = cdOffset;
  let totalUncompressed = 0;
  let totalCompressed = 0;

  for (let entryIdx = 0; entryIdx < totalEntries; entryIdx++) {
    if (offset + 46 > buffer.length || buffer.readUInt32LE(offset) !== 0x02014b50) {
      return {
        ok: false,
        message: "Header internal berkas .xlsx tidak valid.",
      };
    }

    const compressedSize = buffer.readUInt32LE(offset + 20);
    const uncompressedSize = buffer.readUInt32LE(offset + 24);
    const fileNameLen = buffer.readUInt16LE(offset + 28);
    const extraLen = buffer.readUInt16LE(offset + 30);
    const commentLen = buffer.readUInt16LE(offset + 32);

    totalCompressed += compressedSize;
    totalUncompressed += uncompressedSize;

    if (totalUncompressed > MAX_UNCOMPRESSED_BYTES) {
      return {
        ok: false,
        message:
          "Ukuran data terkompresi dalam file Excel melebihi batas keamanan (50 MB).",
      };
    }
    if (compressedSize > 0 && uncompressedSize / compressedSize > MAX_COMPRESSION_RATIO && uncompressedSize > 1024 * 1024) {
      return {
        ok: false,
        message:
          "Rasio kompresi file Excel mencurigakan dan ditolak demi keamanan sistem.",
      };
    }

    offset += 46 + fileNameLen + extraLen + commentLen;
  }

  if (totalCompressed > 0 && totalUncompressed / totalCompressed > MAX_COMPRESSION_RATIO && totalUncompressed > 1024 * 1024) {
    return {
      ok: false,
      message:
        "Rasio kompresi keseluruhan file Excel melebihi batas keamanan.",
    };
  }

  return { ok: true };
}

export async function createWarga(
  payload: CreateWargaInput & {
    is_bayi_tanpa_nik?: boolean;
    sumber?: "MEJA_PENDAFTARAN" | "BIDAN";
  },
): Promise<WargaWithDerived> {
  const validated = createWargaSchema.parse(payload);

  const result = await prisma.$transaction(async (tx) => {
    let nik = validated.nik;

    // Auto-generate NIK Sementara untuk bayi tanpa NIK KTP (§1.2, §4.3)
    if (payload.is_bayi_tanpa_nik || !nik) {
      const tanggalLahir = new Date(validated.tanggal_lahir);
      nik = await generateNikSementara(
        tanggalLahir,
        validated.jenis_kelamin,
        tx,
      );
    } else {
      // Validasi keunikan NIK sebelum penyimpanan (§14.1, §14.3, §14.4, §4.5)
      const uniqueness = await checkNikUniqueness(nik, undefined, tx);
      if (!uniqueness.isUnique) {
        throw new Error(PESAN_NIK_SUDAH_TERDAFTAR);
      }
    }

    // Validasi keaktifan RW/RT terhadap konfigurasi wilayah dinamis
    await assertRtRwSelectable(validated.rt_rw, { db: tx });

    // Validasi status_medis jika disertakan (§1.17, §4.2, §8.6)
    const aturanAktifCreate = await getAturanStatusUsiaAktif({ db: tx });
    const ambangCreate = getAmbangUsia(aturanAktifCreate);
    let statusMedisVal: status_medis | null = null;
    if (validated.status_medis) {
      const { usia } = hitungDerivedWarga(
        new Date(validated.tanggal_lahir),
        null,
        null,
        validated.jenis_kelamin,
        aturanAktifCreate,
      );
      if (validated.jenis_kelamin !== "Perempuan") {
        throw new Error("Status medis hanya dapat ditetapkan kepada sasaran berjenis kelamin Perempuan.");
      }
      if (usia < ambangCreate.statusMedisMinTahun) {
        throw new Error(`Status medis tidak berlaku untuk warga berusia di bawah ${ambangCreate.statusMedisMinTahun} tahun.`);
      }
      if (usia > ambangCreate.statusMedisMaxTahun) {
        throw new Error(`Status medis hanya dapat ditetapkan kepada sasaran berusia di bawah ${ambangCreate.lansiaMinTahun} tahun.`);
      }
      statusMedisVal = toPrismaStatusMedis[validated.status_medis] ?? (validated.status_medis as status_medis);
    }

    const statusKeaktifan = validated.status_keaktifan_warga
      ? toPrismaStatusKeaktifan[validated.status_keaktifan_warga] ?? "AKTIF"
      : "AKTIF";

    let tglMeninggal: Date | null = null;
    if (statusKeaktifan === "MENINGGAL") {
      tglMeninggal = validated.tanggal_meninggal ? new Date(validated.tanggal_meninggal) : new Date();
      statusMedisVal = null; // Status medis otomatis di-reset saat Meninggal (§1.19)
    }

    const row = await tx.master_warga.create({
      data: {
        nik,
        nama: validated.nama,
        jenis_kelamin: toPrismaJenisKelamin[validated.jenis_kelamin] ?? (validated.jenis_kelamin as jenis_kelamin),
        tanggal_lahir: new Date(validated.tanggal_lahir),
        no_kk: validated.no_kk,
        status_keluarga: toPrismaStatusKeluarga[validated.status_keluarga] ?? (validated.status_keluarga as status_keluarga),
        status_pernikahan: toPrismaStatusPernikahan[validated.status_pernikahan] ?? (validated.status_pernikahan as status_pernikahan),
        nama_pasangan: validated.nama_pasangan ?? null,
        nama_ayah: validated.nama_ayah ?? null,
        nama_ibu: validated.nama_ibu ?? null,
        rt_rw: validated.rt_rw,
        domisili: validated.domisili
          ? (toPrismaDomisili[validated.domisili] ?? ("WARGA_ASLI" as domisili))
          : ("WARGA_ASLI" as domisili),
        alamat: validated.alamat ?? null,
        no_hp: validated.no_hp ?? null,
        status_medis: statusMedisVal,
        status_keaktifan_warga: statusKeaktifan,
        tanggal_meninggal: tglMeninggal,
      },
    });

    // Inisialisasi siklus reproduksi aktif jika warga perempuan baru berstatus medis reproduksi (§13.2)
    // Sesuai kriteria: hanya untuk warga perempuan dengan status medis "Ibu Hamil", "Ibu Nifas", atau "Ibu Menyusui".
    if (
      validated.jenis_kelamin === "Perempuan" &&
      statusMedisVal !== null &&
      (validated.status_medis === "Ibu Hamil" ||
        validated.status_medis === "Ibu Nifas" ||
        validated.status_medis === "Ibu Menyusui")
    ) {
      await tx.siklus_reproduksi.create({
        data: {
          warga_id: row.id,
          is_active: true,
        },
      });

      let actorModule = "Bidan";
      let namaAktorSnapshot = "Bidan Desa";
      if (payload.sumber === "MEJA_PENDAFTARAN") {
        actorModule = "Meja Pendaftaran";
        namaAktorSnapshot = "Petugas Meja Pendaftaran";
      } else {
        const activeBidan = await tx.bidan.findFirst({
          orderBy: { id: "asc" },
          select: { nama_bidan: true },
        });
        namaAktorSnapshot = activeBidan?.nama_bidan?.trim() || "Bidan Desa";
      }

      await tx.riwayat_status_medis.create({
        data: {
          warga_id: row.id,
          status_medis_lama: null,
          status_medis_baru: statusMedisVal,
          diubah_oleh_modul: actorModule,
          nama_aktor_snapshot: namaAktorSnapshot,
          sumber_tanggal_mulai: "REKAM_STATUS",
        },
      });
    }

    // Snapshot tambahan untuk warga baru setelah tanggal 1 (§4.8, §4.9).
    // Dibuat atomik dalam transaksi yang sama; master_warga.created_at
    // menjadi representasi resmi event warga baru.
    await buatSnapshotWarga(row.id, tx);

    // Event Notifikasi Modul Bidan (push HTTP dikirim setelah transaksi commit):
    // Sesuai _Spesifik/Pendaftaran_Pendaftaran.md §5.1:
    // Format wajib: “Meja pendaftaran telah menambahkan warga baru bernama [Nama]”
    const notifMessage =
      payload.sumber === "MEJA_PENDAFTARAN"
        ? `Meja pendaftaran telah menambahkan warga baru bernama ${row.nama}`
        : `Warga baru ${row.nama} ditambahkan`;
    await kirimNotifikasiBidan(notifMessage, tx);

    const logEntry =
      payload.sumber === "MEJA_PENDAFTARAN"
        ? {
            kategori_aktivitas: "Data Warga" as const,
            jenis_ikon_status: "Success" as const,
            nama_aktor_snapshot: "Kader Meja Pendaftaran",
            jabatan_aktor_snapshot: "Kader",
            deskripsi_aktivitas: `Meja pendaftaran menambahkan data warga baru: ${row.nama} (ID: ${row.id}, NIK: ${maskNikForLog(nik)})`,
          }
        : {
            kategori_aktivitas: "Data Warga" as const,
            jenis_ikon_status: "Success" as const,
            nama_aktor_snapshot: "Bidan Desa",
            jabatan_aktor_snapshot: "Bidan",
            deskripsi_aktivitas: `Menambahkan data warga baru: ${row.nama} (ID: ${row.id}, NIK: ${maskNikForLog(nik)})`,
          };

    const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });
    return {
      warga: withDerived(row, undefined, aturanAktif),
      notifMessage,
      logEntry,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  invalidateSasaranCache();
  await recordLogAktivitas(result.logEntry);
  void dispatchWebPushBidan(result.notifMessage);
  return result.warga;
}

// ─── Get Warga ────────────────────────────────────────────────────────────────

/**
 * Mengambil satu warga berdasarkan id, beserta derived attributes.
 * @throws Error jika tidak ditemukan.
 */
export async function getWargaById(id: number): Promise<WargaWithDerived> {
  const [row, aturanAktif] = await Promise.all([
    prisma.master_warga.findUniqueOrThrow({ where: { id } }),
    getAturanStatusUsiaAktif(),
  ]);
  return withDerived(row, undefined, aturanAktif);
}

// ─── List Warga ───────────────────────────────────────────────────────────────

function buildWargaWhereAndOrder(filter: ListWargaFilter) {
  const {
    rt_rw,
    rw,
    rt,
    domisili,
    jenis_kelamin: jenisKelaminFilter,
    status_keaktifan_warga: statusKeaktifan,
    nama,
    query,
    searchNamaNikOnly = false,
    sort = "a-z",
  } = filter;

  const whereConditions: Record<string, unknown>[] = [];

  if (jenisKelaminFilter) {
    const mappedJk = toPrismaJenisKelamin[jenisKelaminFilter.trim()];
    if (mappedJk) {
      whereConditions.push({ jenis_kelamin: mappedJk });
    }
  }

  if (domisili) {
    const domUpper = domisili.trim().toUpperCase();
    if (domUpper === "WARGA ASLI" || domUpper === "WARGA_ASLI") {
      whereConditions.push({ domisili: "WARGA_ASLI" });
    } else if (domUpper === "WARGA LUAR" || domUpper === "WARGA_LUAR") {
      whereConditions.push({ domisili: "WARGA_LUAR" });
    }
  }

  if (rt_rw) {
    whereConditions.push({ rt_rw });
  } else {
    const rtRwWhere = buildExactRtRwFieldFilter("rt_rw", rw, rt);
    if (rtRwWhere) {
      whereConditions.push(rtRwWhere);
    }
  }

  let statusCondition: status_keaktifan_warga | undefined = undefined;
  const statusUpper = statusKeaktifan ? statusKeaktifan.trim().toUpperCase() : "";
  if (!statusUpper || statusUpper === "SEMUA" || statusUpper === "SEMUA STATUS") {
    statusCondition = undefined;
  } else if (statusUpper === "MENINGGAL") {
    statusCondition = "MENINGGAL" as status_keaktifan_warga;
  } else if (statusUpper === "PINDAH") {
    statusCondition = "PINDAH" as status_keaktifan_warga;
  } else if (statusUpper === "AKTIF") {
    statusCondition = "AKTIF" as status_keaktifan_warga;
  } else if (statusKeaktifan) {
    statusCondition = statusKeaktifan as status_keaktifan_warga;
  }

  if (statusCondition) {
    whereConditions.push({ status_keaktifan_warga: statusCondition });
  }

  // Search condition (startsWith case-insensitive untuk nama, partial search untuk nik atau no_kk §4.1, _Global/03.md §6.1)
  const q = query?.trim() || nama?.trim();
  if (q) {
    if (searchNamaNikOnly) {
      whereConditions.push({
        OR: [
          { nama: { contains: q, mode: "insensitive" } },
          { nik: { contains: q } },
        ],
      });
    } else {
      whereConditions.push({
        OR: [
          { nama: { startsWith: q, mode: "insensitive" } },
          { nik: { contains: q } },
          { no_kk: { contains: q } },
        ],
      });
    }
  }

  const whereClause =
    whereConditions.length === 0
      ? {}
      : whereConditions.length === 1
        ? whereConditions[0]
        : { AND: whereConditions };

  let orderByClause: Record<string, "asc" | "desc"> = { nama: "asc" };
  if (sort === "z-a") {
    orderByClause = { nama: "desc" };
  } else if (sort === "baru-lama") {
    orderByClause = { created_at: "desc" };
  } else if (sort === "lama-baru") {
    orderByClause = { created_at: "asc" };
  } else {
    orderByClause = { nama: "asc" };
  }

  return { whereClause, orderByClause };
}

/**
 * Mengambil daftar warga dengan filter opsional, beserta derived attributes.
 *
 * Filter `sasaran_individu` diterapkan secara post-processing karena
 * sasaran_individu adalah derived attribute (tidak ada di database).
 */
export async function listWarga(
  filter: ListWargaFilter = {},
): Promise<WargaWithDerived[]> {
  const { limit, offset = 0, sasaran_individu: sasaranFilter } = filter;
  const { whereClause, orderByClause } = buildWargaWhereAndOrder(filter);
  const defaultRefDate = getRefDate(null);
  const aturanAktif = await getAturanStatusUsiaAktif();

  // Filter sasaran_individu secara post-processing (derived attribute)
  if (sasaranFilter) {
    const candidateRows = await prisma.master_warga.findMany({
      where: whereClause,
      orderBy: orderByClause,
      select: {
        id: true,
        tanggal_lahir: true,
        tanggal_meninggal: true,
        status_medis: true,
        jenis_kelamin: true,
      },
    });

    const matchingIds: number[] = [];
    for (const row of candidateRows) {
      const jenisKelaminLabel = fromPrismaJenisKelamin[row.jenis_kelamin] ?? (row.jenis_kelamin as string);
      const statusMedisLabel = row.status_medis
        ? (fromPrismaStatusMedis[row.status_medis] ?? (row.status_medis as string))
        : null;

      const refDate = row.tanggal_meninggal
        ? getRefDate(row.tanggal_meninggal)
        : defaultRefDate;

      const usia = hitungUsia(row.tanggal_lahir, refDate);
      const usia_bulan = hitungUsiaBulan(row.tanggal_lahir, refDate);
      const sasaran = hitungSasaranIndividu(
        usia_bulan,
        usia,
        statusMedisLabel,
        jenisKelaminLabel,
        aturanAktif,
      );

      if (sasaran === sasaranFilter) {
        matchingIds.push(row.id);
      }
    }

    const targetIds = limit !== undefined ? matchingIds.slice(offset, offset + limit) : matchingIds.slice(offset);
    if (targetIds.length === 0) return [];

    const pageRows = await prisma.master_warga.findMany({
      where: { id: { in: targetIds } },
    });

    const pageRowMap = new Map<number, (typeof pageRows)[0]>();
    for (const r of pageRows) {
      pageRowMap.set(r.id, r);
    }
    const sortedPageRows = targetIds
      .map((id) => pageRowMap.get(id))
      .filter((r): r is (typeof pageRows)[0] => r !== undefined);

    return sortedPageRows.map((r) => withDerived(r, defaultRefDate, aturanAktif));
  }

  const rows = await prisma.master_warga.findMany({
    where: whereClause,
    orderBy: orderByClause,
    ...(limit !== undefined ? { take: limit } : {}),
    ...(offset ? { skip: offset } : {}),
  });

  return rows.map((r) => withDerived(r, defaultRefDate, aturanAktif));
}

/**
 * Mengambil daftar warga terpaginasi untuk Card View Infinite Scroll (§6.1, §6.2)
 * beserta metadata total, hasMore, dan version untuk sinkronisasi real-time (§23.3).
 *
 * Dioptimalkan: Saat memfilter berdasarkan sasaran individu, backend hanya memuat
 * kolom minimal (id, tanggal_lahir, tanggal_meninggal, status_medis, jenis_kelamin)
 * untuk kalkulasi sasaran dalam memori, lalu mengambil data lengkap HANYA untuk
 * baris pada halaman aktif (limit 16). ID hasil filter disimpan sementara di cache.
 */
export async function listWargaPaginated(
  filter: ListWargaFilter = {},
): Promise<PaginatedWargaResult> {
  const { limit = 16, offset = 0, sasaran_individu: sasaranFilter } = filter;
  const { whereClause, orderByClause } = buildWargaWhereAndOrder(filter);
  const defaultRefDate = getRefDate(null);
  const aturanAktif = await getAturanStatusUsiaAktif();

  if (sasaranFilter) {
    const cacheKey = `ids:${aturanFingerprint(aturanAktif)}:${JSON.stringify(whereClause)}:${JSON.stringify(orderByClause)}:${sasaranFilter}`;
    const now = Date.now();
    const cached = filteredIdsCache.get(cacheKey);

    let matchingIds: number[];

    if (cached && cached.expiresAt > now) {
      matchingIds = cached.ids;
    } else {
      const candidateRows = await prisma.master_warga.findMany({
        where: whereClause,
        orderBy: orderByClause,
        select: {
          id: true,
          tanggal_lahir: true,
          tanggal_meninggal: true,
          status_medis: true,
          jenis_kelamin: true,
        },
      });

      matchingIds = [];
      for (const row of candidateRows) {
        const jenisKelaminLabel = fromPrismaJenisKelamin[row.jenis_kelamin] ?? (row.jenis_kelamin as string);
        const statusMedisLabel = row.status_medis
          ? (fromPrismaStatusMedis[row.status_medis] ?? (row.status_medis as string))
          : null;

        const refDate = row.tanggal_meninggal
          ? getRefDate(row.tanggal_meninggal)
          : defaultRefDate;

        const usia = hitungUsia(row.tanggal_lahir, refDate);
        const usia_bulan = hitungUsiaBulan(row.tanggal_lahir, refDate);
        const sasaran = hitungSasaranIndividu(
          usia_bulan,
          usia,
          statusMedisLabel,
          jenisKelaminLabel,
          aturanAktif,
        );

        if (sasaran === sasaranFilter) {
          matchingIds.push(row.id);
        }
      }

      setFilteredIdsCache(cacheKey, matchingIds);
    }

    const total = matchingIds.length;
    const pageIds = matchingIds.slice(offset, offset + limit);

    if (pageIds.length === 0) {
      return {
        warga: [],
        total,
        hasMore: false,
        version: Date.now(),
      };
    }

    const pageRows = await prisma.master_warga.findMany({
      where: { id: { in: pageIds } },
    });

    const pageRowMap = new Map<number, (typeof pageRows)[0]>();
    for (const r of pageRows) {
      pageRowMap.set(r.id, r);
    }
    const sortedPageRows = pageIds
      .map((id) => pageRowMap.get(id))
      .filter((r): r is (typeof pageRows)[0] => r !== undefined);

    const pageWarga = sortedPageRows.map((r) => withDerived(r, defaultRefDate, aturanAktif));

    return {
      warga: pageWarga,
      total,
      hasMore: offset + pageWarga.length < total,
      version: Date.now(),
    };
  }

  const [total, rows] = await Promise.all([
    prisma.master_warga.count({ where: whereClause }),
    prisma.master_warga.findMany({
      where: whereClause,
      orderBy: orderByClause,
      take: limit,
      skip: offset,
    }),
  ]);

  const pageWarga = rows.map((r) => withDerived(r, defaultRefDate, aturanAktif));
  return {
    warga: pageWarga,
    total,
    hasMore: offset + pageWarga.length < total,
    version: Date.now(),
  };
}

/**
 * Mengambil daftar warga dengan nama yang persis sama (case-insensitive)
 * untuk menangani kasus nama duplikat pada pencarian/pemilihan (§3.3).
 */
export async function getWargaByExactName(
  nama: string,
): Promise<WargaWithDerived[]> {
  const trimmed = nama.trim();
  if (!trimmed) return [];

  const [rows, aturanAktif] = await Promise.all([
    prisma.master_warga.findMany({
      where: {
        nama: {
          equals: trimmed,
          mode: "insensitive",
        },
      },
      orderBy: { id: "asc" },
    }),
    getAturanStatusUsiaAktif(),
  ]);

  return rows.map((r) => withDerived(r, undefined, aturanAktif));
}

// ─── Lookup Anggota Keluarga by No KK & Smart Pre-fill Relasi ─────────────────

export interface AnggotaKeluargaKK {
  id: number;
  nik: string;
  nama: string;
  jenis_kelamin: string;
  status_keluarga: string;
  status_keaktifan_warga: string;
}

export interface AutoFillRelasiResult {
  nama_ayah: string;
  nama_ibu: string;
  nama_pasangan: string;
}

/**
 * Mengambil daftar anggota keluarga aktif dalam 1 Nomor Kartu Keluarga (no_kk).
 * Hanya warga berstatus keaktifan "Aktif" (AKTIF) yang diambil.
 */
export async function getAnggotaKeluargaByNoKk(
  noKk: string,
  tx: { master_warga: { findMany: typeof prisma.master_warga.findMany } } = prisma,
): Promise<AnggotaKeluargaKK[]> {
  const cleanNoKk = noKk ? noKk.trim() : "";
  if (!cleanNoKk || cleanNoKk.length !== 16 || !/^\d{16}$/.test(cleanNoKk)) {
    return [];
  }

  const rows = await tx.master_warga.findMany({
    where: {
      no_kk: cleanNoKk,
      status_keaktifan_warga: "AKTIF",
    },
    select: {
      id: true,
      nik: true,
      nama: true,
      jenis_kelamin: true,
      status_keluarga: true,
      status_keaktifan_warga: true,
    },
    orderBy: {
      id: "asc",
    },
  });

  return rows.map((r) => ({
    id: r.id,
    nik: r.nik,
    nama: r.nama,
    jenis_kelamin: fromPrismaJenisKelamin[r.jenis_kelamin] ?? (r.jenis_kelamin as string),
    status_keluarga: fromPrismaStatusKeluarga[r.status_keluarga] ?? (r.status_keluarga as string),
    status_keaktifan_warga: r.status_keaktifan_warga === "AKTIF" ? "Aktif" : (r.status_keaktifan_warga as string),
  }));
}

/**
 * Menghitung nilai pengisian otomatis (Smart Pre-fill) untuk Nama Ayah, Nama Ibu, dan Nama Pasangan
 * berdasarkan daftar anggota keluarga dalam No KK yang sama.
 */
export function hitungAutoFillRelasiKeluarga(
  anggotaKeluarga: Array<{
    nama: string;
    jenis_kelamin: string;
    status_keluarga: string;
  }>,
  statusKeluargaTarget?: string | null,
  jenisKelaminTarget?: string | null,
): AutoFillRelasiResult {
  const result: AutoFillRelasiResult = {
    nama_ayah: "",
    nama_ibu: "",
    nama_pasangan: "",
  };

  if (!statusKeluargaTarget || !anggotaKeluarga || anggotaKeluarga.length === 0) {
    return result;
  }

  // Normalisasi anggota keluarga
  const normalizedMembers = anggotaKeluarga.map((m) => {
    const jk = fromPrismaJenisKelamin[m.jenis_kelamin] ?? m.jenis_kelamin;
    const sk = fromPrismaStatusKeluarga[m.status_keluarga] ?? m.status_keluarga;
    return {
      nama: m.nama,
      jenis_kelamin: jk,
      status_keluarga: sk,
    };
  });

  const kepalaKeluargaList = normalizedMembers.filter(
    (m) => m.status_keluarga === "Kepala Keluarga"
  );
  const kepalaKeluargaLaki = kepalaKeluargaList.find(
    (m) => m.jenis_kelamin === "Laki-laki"
  );
  const kepalaKeluargaPerempuan = kepalaKeluargaList.find(
    (m) => m.jenis_kelamin === "Perempuan"
  );
  const istriList = normalizedMembers.filter(
    (m) => m.status_keluarga === "Istri"
  );

  const normalizedStatus = fromPrismaStatusKeluarga[statusKeluargaTarget] ?? statusKeluargaTarget;
  const normalizedJk = jenisKelaminTarget
    ? (fromPrismaJenisKelamin[jenisKelaminTarget] ?? jenisKelaminTarget)
    : undefined;

  switch (normalizedStatus) {
    case "Anak": {
      // 1. Nama Ayah: Kepala Keluarga (Laki-laki)
      if (kepalaKeluargaLaki) {
        result.nama_ayah = kepalaKeluargaLaki.nama;
      }

      // 2. Nama Ibu:
      // Kasus Poligami (> 1 Istri): JANGAN diisi otomatis (biarkan kosong)
      if (istriList.length > 1) {
        result.nama_ibu = "";
      } else if (istriList.length === 1 && istriList[0]) {
        result.nama_ibu = istriList[0].nama;
      } else if (kepalaKeluargaPerempuan) {
        // Single parent / Janda (Kepala Keluarga Perempuan)
        result.nama_ibu = kepalaKeluargaPerempuan.nama;
      }
      break;
    }

    case "Kepala Keluarga": {
      // Bagi warga berstatus Kepala Keluarga (Laki-laki): terisi dari Istri
      // Jika poligami (> 1 Istri): biarkan kosong
      if (normalizedJk === "Laki-laki" || !normalizedJk) {
        if (istriList.length === 1 && istriList[0]) {
          result.nama_pasangan = istriList[0].nama;
        } else {
          result.nama_pasangan = "";
        }
      }
      break;
    }

    case "Istri": {
      // Bagi warga berstatus Istri (Perempuan): terisi otomatis dari Kepala Keluarga
      // Tetap terisi meski dalam kondisi poligami
      if (kepalaKeluargaLaki) {
        result.nama_pasangan = kepalaKeluargaLaki.nama;
      } else if (kepalaKeluargaList.length > 0 && kepalaKeluargaList[0]) {
        result.nama_pasangan = kepalaKeluargaList[0].nama;
      }
      break;
    }

    case "Lainnya":
    default: {
      // Tidak ada pengisian otomatis
      break;
    }
  }

  return result;
}

/**
 * Interface baris data untuk kalkulasi relasi keluarga import warga.
 */
export interface WargaRelasiRow {
  nama: string;
  nik: string;
  jenis_kelamin: string;
  status_keluarga: string;
  no_kk: string;
  nama_ayah?: string | null;
  nama_ibu?: string | null;
  nama_pasangan?: string | null;
}

/**
 * Sanitasi nilai string relasi keluarga (Nama Ayah, Nama Ibu, Nama Pasangan).
 * Membuang whitespace dan tanda strip ("-").
 * DILARANG menggunakan tanda strip ("-"); jika relasi kosong atau "-", kembalikan null.
 */
export function sanitizeRelasi(val?: string | null): string | null {
  if (!val) return null;
  const trimmed = val.trim();
  if (trimmed === "" || trimmed === "-") return null;
  return trimmed;
}

/**
 * Otomatisasi Relasi Keluarga (Smart Auto-fill) pada Mesin Import Data Warga.
 * 
 * Aturan:
 * 1. Mendeteksi hubungan keluarga dari dua sumber:
 *    - Antar-baris dalam file/batch Excel yang sama dengan No KK yang sama.
 *    - Data warga yang sudah ada di database dengan No KK yang sama.
 * 2. Prioritas manual: Jika kolom nama_ayah, nama_ibu, atau nama_pasangan SUDAH TERISI teks,
 *    pertahankan nilai tersebut (JANGAN ditimpa).
 * 3. Jika kolom kosong (null, string kosong, atau "-"), isi otomatis berdasarkan status_keluarga:
 *    - Anak:
 *      * nama_ayah: Kepala Keluarga (Laki-laki)
 *      * nama_ibu: Istri, atau Kepala Keluarga (Perempuan) jika janda/single parent
 *      * nama_pasangan: null
 *    - Kepala Keluarga (Laki-laki):
 *      * nama_pasangan: Istri
 *      * nama_ayah & nama_ibu: null
 *    - Istri (Perempuan):
 *      * nama_pasangan: Kepala Keluarga
 *      * nama_ayah & nama_ibu: null
 *    - Lainnya: null
 * 4. Edge Cases:
 *    - Poligami (> 1 Istri dalam 1 No KK):
 *      * nama_ibu pada Anak: JANGAN diisi (null) demi ketepatan biologis.
 *      * nama_pasangan pada Kepala Keluarga: JANGAN diisi (null).
 *      * nama_pasangan pada masing-masing Istri: TETAP terisi Kepala Keluarga.
 *    - Single Parent:
 *      * Duda: nama_ayah terisi, nama_ibu & nama_pasangan null.
 *      * Janda: nama_ibu terisi, nama_ayah & nama_pasangan null.
 *    - Urutan baris acak: Pengelompokan No KK dilakukan di awal sehingga tidak terpengaruh urutan.
 *    - Format nilai: Dilarang menggunakan tanda strip ("-"), simpan null jika tidak ditemukan relasi.
 */
export async function autoFillRelasiImportWarga<T extends WargaRelasiRow>(
  rows: T[],
  tx: { master_warga: { findMany: typeof prisma.master_warga.findMany } } = prisma,
): Promise<void> {
  if (!rows || rows.length === 0) return;

  // 1. Kumpulkan seluruh No KK yang ada dari baris-baris data
  const distinctNoKks = Array.from(
    new Set(rows.map((r) => r.no_kk?.trim() || "").filter(Boolean)),
  );

  // 2. Ambil data warga yang sudah ada di database untuk No KK terkait
  const dbMembersByKk = new Map<
    string,
    Array<{
      nik: string;
      nama: string;
      jenis_kelamin: string;
      status_keluarga: string;
    }>
  >();

  if (distinctNoKks.length > 0) {
    for (let i = 0; i < distinctNoKks.length; i += IMPORT_DB_BATCH_SIZE) {
      const chunk = distinctNoKks.slice(i, i + IMPORT_DB_BATCH_SIZE);
      try {
        const existingInDb = await tx.master_warga.findMany({
          where: {
            no_kk: { in: chunk },
          },
          select: {
            nik: true,
            nama: true,
            jenis_kelamin: true,
            status_keluarga: true,
            no_kk: true,
          },
        });

        if (existingInDb && Array.isArray(existingInDb)) {
          for (const w of existingInDb) {
            const cleanKk = w.no_kk.trim();
            const list = dbMembersByKk.get(cleanKk) || [];
            list.push({
              nik: w.nik,
              nama: w.nama,
              jenis_kelamin: fromPrismaJenisKelamin[w.jenis_kelamin] ?? (w.jenis_kelamin as string),
              status_keluarga: fromPrismaStatusKeluarga[w.status_keluarga] ?? (w.status_keluarga as string),
            });
            dbMembersByKk.set(cleanKk, list);
          }
        }
      } catch {
        // Fallback aman apabila findMany pada tx adalah mock tanpa query no_kk
      }
    }
  }

  // 3. Kelompokkan baris import berdasarkan No KK
  const rowsByKk = new Map<string, T[]>();
  for (const row of rows) {
    const cleanKk = row.no_kk?.trim() || "";
    if (cleanKk) {
      const list = rowsByKk.get(cleanKk) || [];
      list.push(row);
      rowsByKk.set(cleanKk, list);
    }
  }

  // 4. Lakukan pemetaan relasi untuk setiap No KK
  for (const [cleanKk, kkRows] of rowsByKk.entries()) {
    const dbMembers = dbMembersByKk.get(cleanKk) || [];

    const combinedMembers: Array<{
      nik?: string;
      nama: string;
      jenis_kelamin: string;
      status_keluarga: string;
    }> = [];

    const seenNiks = new Set<string>();

    // Tambahkan seluruh baris dari batch saat ini (urutan baris acak tetap terkumpul)
    for (const r of kkRows) {
      const cleanNik = r.nik?.trim() || "";
      if (cleanNik) {
        seenNiks.add(cleanNik);
      }
      if (r.nama && r.nama.trim()) {
        combinedMembers.push({
          nik: cleanNik,
          nama: r.nama.trim(),
          jenis_kelamin: fromPrismaJenisKelamin[r.jenis_kelamin] ?? r.jenis_kelamin,
          status_keluarga: fromPrismaStatusKeluarga[r.status_keluarga] ?? r.status_keluarga,
        });
      }
    }

    // Tambahkan anggota dari database yang belum ada di batch saat ini
    for (const dbm of dbMembers) {
      const cleanNik = dbm.nik?.trim() || "";
      if (!cleanNik || !seenNiks.has(cleanNik)) {
        combinedMembers.push(dbm);
      }
    }

    // Terapkan auto-fill pada setiap baris dalam KK
    for (const row of kkRows) {
      const autoFill = hitungAutoFillRelasiKeluarga(
        combinedMembers,
        row.status_keluarga,
        row.jenis_kelamin,
      );

      const existingNamaAyah = sanitizeRelasi(row.nama_ayah);
      const existingNamaIbu = sanitizeRelasi(row.nama_ibu);
      const existingNamaPasangan = sanitizeRelasi(row.nama_pasangan);

      // Prioritas 1: Jika sudah terisi teks manual oleh pengguna, pertahankan (JANGAN ditimpa)
      // Prioritas 2: Jika kosong / "-", gunakan hasil auto-fill (atau null jika tidak ada)
      row.nama_ayah = existingNamaAyah ?? sanitizeRelasi(autoFill.nama_ayah);
      row.nama_ibu = existingNamaIbu ?? sanitizeRelasi(autoFill.nama_ibu);
      row.nama_pasangan = existingNamaPasangan ?? sanitizeRelasi(autoFill.nama_pasangan);
    }
  }
}

// ─── Update Warga ─────────────────────────────────────────────────────────────

/**
 * Memperbarui data warga.
 * Jika NIK baru disertakan, backend memvalidasi keunikannya (§1.2).
 *
 * Perubahan NIK menggunakan `id` sebagai kunci — tidak ada cascade (§1.2).
 */
export async function updateWarga(
  id: number,
  payload: UpdateWargaInput,
): Promise<WargaWithDerived> {
  const validated = updateWargaSchema.parse(payload);

  const result = await prisma.$transaction(async (tx) => {
    // Validasi keunikan NIK & eksistensi wilayah di dalam transaksi atomik
    if (validated.nik !== undefined) {
      const uniqueness = await checkNikUniqueness(validated.nik, id, tx);
      if (!uniqueness.isUnique) {
        throw new Error(PESAN_NIK_SUDAH_TERDAFTAR);
      }
    }

    if (validated.rt_rw !== undefined) {
      const existing = await tx.master_warga.findUnique({
        where: { id },
        select: { rt_rw: true },
      });
      await assertRtRwSelectable(validated.rt_rw, {
        allowExisting: existing?.rt_rw ?? null,
        db: tx,
      });
    }

    const row = await tx.master_warga.update({
      where: { id },
      data: {
        ...(validated.nik !== undefined ? { nik: validated.nik } : {}),
        ...(validated.nama !== undefined ? { nama: validated.nama } : {}),
        ...(validated.jenis_kelamin !== undefined
          ? {
            jenis_kelamin:
              toPrismaJenisKelamin[validated.jenis_kelamin] ??
              (validated.jenis_kelamin as jenis_kelamin),
          }
          : {}),
        ...(validated.tanggal_lahir !== undefined
          ? { tanggal_lahir: new Date(validated.tanggal_lahir) }
          : {}),
        ...(validated.no_kk !== undefined ? { no_kk: validated.no_kk } : {}),
        ...(validated.status_keluarga !== undefined
          ? {
            status_keluarga:
              toPrismaStatusKeluarga[validated.status_keluarga] ??
              (validated.status_keluarga as status_keluarga),
          }
          : {}),
        ...(validated.status_pernikahan !== undefined
          ? {
            status_pernikahan:
              toPrismaStatusPernikahan[validated.status_pernikahan] ??
              (validated.status_pernikahan as status_pernikahan),
          }
          : {}),
        ...(validated.nama_pasangan !== undefined
          ? { nama_pasangan: validated.nama_pasangan }
          : {}),
        ...(validated.nama_ayah !== undefined
          ? { nama_ayah: validated.nama_ayah }
          : {}),
        ...(validated.nama_ibu !== undefined
          ? { nama_ibu: validated.nama_ibu }
          : {}),
        ...(validated.rt_rw !== undefined ? { rt_rw: validated.rt_rw } : {}),
        ...(validated.domisili !== undefined
          ? {
            domisili:
              toPrismaDomisili[validated.domisili] ??
              (validated.domisili as domisili),
          }
          : {}),
        ...(validated.alamat !== undefined ? { alamat: validated.alamat } : {}),
        ...(validated.no_hp !== undefined ? { no_hp: validated.no_hp } : {}),
      },
    });

    const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });
    return withDerived(row, undefined, aturanAktif);
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  invalidateSasaranCache();
  return result;
}

// ─── Validasi Keunikan NIK (§14) ─────────────────────────────────────────────

/**
 * Memeriksa ketersediaan dan keunikan NIK terhadap database (§14.1, §14.3, §14.4).
 * Pada operasi Edit, excludeWargaId digunakan agar NIK milik warga yang diedit
 * tidak diperlakukan sebagai duplikat dirinya sendiri (§14.3).
 *
 * @param nik            NIK 16 digit yang akan diperiksa
 * @param excludeWargaId ID record warga yang sedang diedit (opsional)
 * @param tx             Instance Prisma atau Prisma Transaction Client (opsional)
 * @returns Object { isUnique: boolean, message?: string }
 */
export async function checkNikUniqueness(
  nik: string,
  excludeWargaId?: number,
  tx: { master_warga: { findFirst: typeof prisma.master_warga.findFirst } } = prisma,
): Promise<{ isUnique: boolean; message?: string }> {
  const existing = await tx.master_warga.findFirst({
    where: {
      nik,
      ...(excludeWargaId !== undefined ? { id: { not: excludeWargaId } } : {}),
    },
    select: { id: true },
  });

  if (existing) {
    return {
      isUnique: false,
      message: PESAN_NIK_SUDAH_TERDAFTAR,
    };
  }

  return { isUnique: true };
}

/**
 * Memeriksa keunikan NIK dalam batch/daftar file Excel dan terhadap database (§14.1, §14.2).
 *
 * @param nikList Daftar NIK yang diperiksa
 * @returns Status validitas dan daftar NIK duplikat
 */
export async function validasiKeunikanNikBatch(
  nikList: string[],
): Promise<{
  isValid: boolean;
  duplicateInBatch: string[];
  duplicateInDb: string[];
  message?: string;
}> {
  const seen = new Set<string>();
  const duplicateInBatch = new Set<string>();

  for (const nik of nikList) {
    if (seen.has(nik)) {
      duplicateInBatch.add(nik);
    }
    seen.add(nik);
  }

  const existingInDb = await prisma.master_warga.findMany({
    where: {
      nik: { in: Array.from(seen) },
    },
    select: { nik: true },
  });

  const duplicateInDb = existingInDb.map((row) => row.nik);

  const isValid = duplicateInBatch.size === 0 && duplicateInDb.length === 0;

  return {
    isValid,
    duplicateInBatch: Array.from(duplicateInBatch),
    duplicateInDb,
    ...(isValid ? {} : { message: PESAN_NIK_SUDAH_TERDAFTAR }),
  };
}

// ─── Perhitungan 10 Sasaran Individu Real-Time (§3, §20) ─────────────────────

/**
 * Menghitung secara real-time jumlah pada tepat 10 Card View Sasaran Individu (§1.2, §3.1, §3.2).
 *
 * 10 Sasaran Individu:
 *   1. Bayi (0–11 bulan)
 *   2. Balita (12–59 bulan)
 *   3. Apras (60–71 bulan)
 *   4. Anak (6–9 tahun)
 *   5. Remaja (10–17 tahun)
 *   6. Dewasa (18–59 tahun)
 *   7. Lansia (60 tahun ke atas)
 *   8. Ibu Hamil (override status medis, Perempuan < 60 tahun)
 *   9. Ibu Nifas (override status medis, Perempuan < 60 tahun)
 *   10. Ibu Menyusui (override status medis, Perempuan < 60 tahun)
 *
 * Nilai 0 ditampilkan jika jumlah bernilai nol (zero-state, §2.2).
 * Default filter status_keaktifan_warga: 'Aktif' (§5.2).
 */
export async function getJumlahSasaranIndividu(
  filter: FilterJumlahSasaran = {},
): Promise<HasilJumlahSasaranIndividu> {
  const { rw, rt, domisili: domisiliRaw, status_keaktifan_warga: statusKeaktifan } = filter;

  let domisiliFilter: domisili | undefined = undefined;
  const domUpper = domisiliRaw ? domisiliRaw.trim().toUpperCase() : "";
  if (domUpper === "WARGA ASLI" || domUpper === "WARGA_ASLI") {
    domisiliFilter = "WARGA_ASLI" as domisili;
  } else if (domUpper === "WARGA LUAR" || domUpper === "WARGA_LUAR") {
    domisiliFilter = "WARGA_LUAR" as domisili;
  }

  const aturanAktif = await getAturanStatusUsiaAktif();
  const cacheKey = `sasaran:${aturanFingerprint(aturanAktif)}:${rw || "ALL"}:${rt || "ALL"}:${domisiliFilter || "ALL"}:${statusKeaktifan || "Aktif"}`;
  const now = Date.now();
  const cached = sasaranCountCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    return cached.data;
  }

  const whereConditions: Record<string, unknown>[] = [];
  if (domisiliFilter) {
    whereConditions.push({ domisili: domisiliFilter });
  }
  const rtRwWhere = buildExactRtRwFieldFilter("rt_rw", rw, rt);
  if (rtRwWhere) {
    whereConditions.push(rtRwWhere);
  }

  let statusFilter: status_keaktifan_warga | undefined = "AKTIF" as status_keaktifan_warga;
  const statusUpper = statusKeaktifan ? statusKeaktifan.trim().toUpperCase() : "";
  if (statusUpper === "SEMUA" || statusUpper === "SEMUA STATUS") {
    statusFilter = undefined;
  } else if (statusUpper === "MENINGGAL") {
    statusFilter = "MENINGGAL" as status_keaktifan_warga;
  } else if (statusUpper === "PINDAH") {
    statusFilter = "PINDAH" as status_keaktifan_warga;
  } else if (statusUpper === "AKTIF") {
    statusFilter = "AKTIF" as status_keaktifan_warga;
  }

  if (statusFilter) {
    whereConditions.push({ status_keaktifan_warga: statusFilter });
  }

  const whereClause =
    whereConditions.length === 0
      ? {}
      : whereConditions.length === 1
        ? whereConditions[0]
        : { AND: whereConditions };

  const rows = await prisma.master_warga.findMany({
    where: whereClause,
    select: {
      tanggal_lahir: true,
      tanggal_meninggal: true,
      status_medis: true,
      jenis_kelamin: true,
    },
  });

  const counts: JumlahSasaranIndividu = {
    Bayi: 0,
    Balita: 0,
    Apras: 0,
    Anak: 0,
    Remaja: 0,
    Dewasa: 0,
    Lansia: 0,
    "Ibu Hamil": 0,
    "Ibu Nifas": 0,
    "Ibu Menyusui": 0,
  };

  const defaultRefDate = getRefDate(null);

  for (const row of rows) {
    const jenisKelaminLabel = fromPrismaJenisKelamin[row.jenis_kelamin] ?? (row.jenis_kelamin as string);
    const statusMedisLabel = row.status_medis
      ? (fromPrismaStatusMedis[row.status_medis] ?? (row.status_medis as string))
      : null;

    const refDate = row.tanggal_meninggal
      ? getRefDate(row.tanggal_meninggal)
      : defaultRefDate;

    const usia = hitungUsia(row.tanggal_lahir, refDate);
    const usia_bulan = hitungUsiaBulan(row.tanggal_lahir, refDate);
    const sasaran_individu = hitungSasaranIndividu(
      usia_bulan,
      usia,
      statusMedisLabel,
      jenisKelaminLabel,
      aturanAktif,
    );

    if (sasaran_individu in counts) {
      counts[sasaran_individu as keyof JumlahSasaranIndividu] += 1;
    }
  }

  const total = Object.values(counts).reduce((acc, curr) => acc + curr, 0);

  const result: HasilJumlahSasaranIndividu = {
    counts,
    total,
    timestamp: new Date().toISOString(),
    version: Date.now(),
  };

  sasaranCountCache.set(cacheKey, {
    data: result,
    expiresAt: Date.now() + SASARAN_CACHE_TTL_MS,
  });

  return result;
}


// ─── Update Status Medis ──────────────────────────────────────────────────────

/**
 * Mengambil status antrean aktif/dilewati hari ini (`tanggal_operasional` Asia/Jakarta)
 * untuk sekumpulan warga. Status SELESAI tidak dianggap mengunci status medis.
 */
export async function getActiveQueueMapForWargaIds(
  wargaIds: number[],
  db: Pick<typeof prisma, "antrean"> | Prisma.TransactionClient = prisma,
): Promise<Map<number, status_antrean>> {
  const activeMap = new Map<number, status_antrean>();
  if (wargaIds.length === 0) return activeMap;

  const operationalDate = getOperationalDate();
  const activeQueues = await db.antrean.findMany({
    where: {
      tanggal_operasional: operationalDate,
      status: {
        in: [...ACTIVE_QUEUE_STATUSES_FOR_STATUS_MEDIS_LOCK] as status_antrean[],
      },
      riwayat_pendaftaran: {
        is: {
          warga_id: { in: wargaIds },
        },
      },
    },
    select: {
      status: true,
      riwayat_pendaftaran: {
        select: { warga_id: true },
      },
    },
  });

  for (const queue of activeQueues) {
    const wargaId = queue.riwayat_pendaftaran?.warga_id;
    if (typeof wargaId === "number") {
      activeMap.set(wargaId, queue.status);
    }
  }

  return activeMap;
}

/**
 * Menentukan alasan singkat penonaktifan tombol "Edit Status Medis" pada submenu Status Medis.
 */
export function resolveStatusMedisDisabledReason(
  warga: { status_keaktifan_warga: string; usia: number },
  sedangDalamAntrean: boolean,
  aturan?: readonly AturanStatusUsiaItem[] | null,
): StatusMedisDisabledReason | null {
  const ambang = getAmbangUsia(aturan);
  if (warga.status_keaktifan_warga === "Meninggal") {
    return "Status Meninggal";
  }
  if (warga.status_keaktifan_warga === "Pindah") {
    return "Status Pindah";
  }
  if (warga.usia < ambang.statusMedisMinTahun) {
    return `Usia < ${ambang.statusMedisMinTahun} thn`;
  }
  if (warga.usia > ambang.statusMedisMaxTahun) {
    return `Lansia ≥ ${ambang.lansiaMinTahun} thn`;
  }
  if (sedangDalamAntrean) {
    return "Dalam Antrean";
  }
  return null;
}

/**
 * Mengambil daftar khusus warga Perempuan terpaginasi untuk submenu Status Medis modul Bidan,
 * lengkap dengan penanda antrean aktif/dilewati hari ini dan alasan penonaktifan tombol.
 */
export async function listStatusMedisWargaPaginated(
  filter: Omit<ListWargaFilter, "jenis_kelamin" | "searchNamaNikOnly"> = {},
): Promise<PaginatedStatusMedisResult> {
  const [result, aturanAktif] = await Promise.all([
    listWargaPaginated({
      ...filter,
      jenis_kelamin: "Perempuan",
      searchNamaNikOnly: true,
      status_keaktifan_warga: filter.status_keaktifan_warga || "Semua",
    }),
    getAturanStatusUsiaAktif(),
  ]);

  const wargaIds = result.warga.map((w) => w.id);
  const activeStatusWargaIds = result.warga
    .filter((w) => w.status_medis !== null)
    .map((w) => w.id);

  const [activeQueueMap, activeCycles, riwayatRows, profilRows] =
    await Promise.all([
      getActiveQueueMapForWargaIds(wargaIds),
      activeStatusWargaIds.length > 0
        ? prisma.siklus_reproduksi.findMany({
            where: {
              warga_id: { in: activeStatusWargaIds },
              is_active: true,
            },
            orderBy: [{ created_at: "desc" }],
            select: {
              warga_id: true,
              hpht: true,
              hpl_estimasi: true,
              tanggal_kunjungan_pertama: true,
              usia_kehamilan_awal: true,
              created_at: true,
            },
          })
        : Promise.resolve([]),
      activeStatusWargaIds.length > 0
        ? prisma.riwayat_status_medis.findMany({
            where: {
              warga_id: { in: activeStatusWargaIds },
            },
            orderBy: [{ diperbarui_pada: "desc" }, { id: "desc" }],
            select: {
              id: true,
              warga_id: true,
              status_medis_lama: true,
              status_medis_baru: true,
              tanggal_mulai_efektif: true,
              estimasi_selesai: true,
              sumber_tanggal_mulai: true,
              catatan_status: true,
              diubah_oleh_modul: true,
              nama_aktor_snapshot: true,
              diperbarui_pada: true,
            },
          })
        : Promise.resolve([]),
      activeStatusWargaIds.length > 0
        ? prisma.profil_riwayat_skrining_warga.findMany({
            where: {
              warga_id: { in: activeStatusWargaIds },
            },
            select: {
              warga_id: true,
              data_awal_ibu_nifas_menyusui: true,
            },
          })
        : Promise.resolve([]),
    ]);

  const cycleByWargaId = new Map<number, SiklusReproduksiPeriodeInput>();
  for (const cycle of activeCycles) {
    if (!cycleByWargaId.has(cycle.warga_id)) {
      cycleByWargaId.set(cycle.warga_id, cycle);
    }
  }

  const riwayatByWargaId = new Map<number, RiwayatStatusMedisRawInput[]>();
  for (const row of riwayatRows) {
    const list = riwayatByWargaId.get(row.warga_id) ?? [];
    list.push({
      id: row.id,
      warga_id: row.warga_id,
      status_medis_lama: normalizeStatusMedisLabel(row.status_medis_lama),
      status_medis_baru: normalizeStatusMedisLabel(row.status_medis_baru),
      diubah_oleh_modul: row.diubah_oleh_modul,
      nama_aktor_snapshot: row.nama_aktor_snapshot,
      diperbarui_pada: row.diperbarui_pada,
      tanggal_mulai_efektif: row.tanggal_mulai_efektif,
      estimasi_selesai: row.estimasi_selesai,
      sumber_tanggal_mulai: row.sumber_tanggal_mulai,
      catatan_status: row.catatan_status,
    });
    riwayatByWargaId.set(row.warga_id, list);
  }

  const profilByWargaId = new Map<number, unknown>();
  for (const profil of profilRows) {
    profilByWargaId.set(profil.warga_id, profil.data_awal_ibu_nifas_menyusui);
  }

  const ambang = getAmbangUsia(aturanAktif);
  const todayYmd = getTodayJakartaYmd();

  const enriched: StatusMedisWargaItem[] = result.warga.map((warga) => {
    const queueStatus = activeQueueMap.get(warga.id) ?? null;
    const sedangDalamAntrean = queueStatus !== null;
    const isLansia = warga.usia > ambang.statusMedisMaxTahun;
    const statusUsia = hitungStatusUsia(
      warga.usia_bulan,
      warga.usia,
      aturanAktif,
    );
    const periodeStatus =
      warga.status_medis !== null
        ? hitungPeriodeStatusAktif({
            statusMedis: warga.status_medis,
            statusKeaktifanWarga: warga.status_keaktifan_warga,
            isLansia,
            activeCycle: cycleByWargaId.get(warga.id) ?? null,
            riwayatRowsDesc: riwayatByWargaId.get(warga.id) ?? [],
            profilDataAwalNifasMenyusui: profilByWargaId.get(warga.id) ?? null,
            todayYmd,
          })
        : null;

    return {
      ...warga,
      status_usia: statusUsia,
      sedang_dalam_antrean: sedangDalamAntrean,
      status_antrean_hari_ini: queueStatus,
      status_medis_disabled_reason: resolveStatusMedisDisabledReason(
        warga,
        sedangDalamAntrean,
        aturanAktif,
      ),
      periode_status: periodeStatus,
    };
  });

  return {
    ...result,
    warga: enriched,
    aturan_status_usia: aturanAktif,
  };
}

/**
 * Mengambil riwayat perubahan status medis per warga secara kronologis (terbaru ke terlama),
 * dilengkapi tanggal mulai efektif, tanggal berakhir, durasi episode, dan catatan opsional.
 */
export async function getRiwayatStatusMedisByWargaId(
  wargaId: number,
): Promise<RiwayatStatusMedisItem[]> {
  const [wargaRow, rows, aturanAktif] = await Promise.all([
    prisma.master_warga.findUnique({
      where: { id: wargaId },
      select: {
        status_keaktifan_warga: true,
        tanggal_meninggal: true,
        tanggal_lahir: true,
        status_medis: true,
      },
    }),
    prisma.riwayat_status_medis.findMany({
      where: { warga_id: wargaId },
      orderBy: [{ diperbarui_pada: "desc" }, { id: "desc" }],
    }),
    getAturanStatusUsiaAktif(),
  ]);

  if (rows.length === 0) return [];

  const statusKeaktifanWarga =
    wargaRow?.status_keaktifan_warga === "MENINGGAL"
      ? "Meninggal"
      : wargaRow?.status_keaktifan_warga === "PINDAH"
        ? "Pindah"
        : "Aktif";

  const ambang = getAmbangUsia(aturanAktif);
  const usia = wargaRow
    ? hitungUsia(wargaRow.tanggal_lahir, getRefDate(wargaRow.tanggal_meninggal))
    : 0;
  const isLansia = Boolean(wargaRow && usia > ambang.statusMedisMaxTahun);

  const rawRows: RiwayatStatusMedisRawInput[] = rows.map((row) => ({
    id: row.id,
    warga_id: row.warga_id,
    status_medis_lama: normalizeStatusMedisLabel(row.status_medis_lama),
    status_medis_baru: normalizeStatusMedisLabel(row.status_medis_baru),
    diubah_oleh_modul: row.diubah_oleh_modul,
    nama_aktor_snapshot: row.nama_aktor_snapshot,
    diperbarui_pada: row.diperbarui_pada,
    tanggal_mulai_efektif: row.tanggal_mulai_efektif,
    estimasi_selesai: row.estimasi_selesai,
    sumber_tanggal_mulai: row.sumber_tanggal_mulai,
    catatan_status: row.catatan_status,
  }));

  return enrichRiwayatStatusMedisEpisodes({
    rowsDesc: rawRows,
    statusKeaktifanWarga,
    tanggalMeninggal: wargaRow?.tanggal_meninggal ?? null,
    isLansia,
    todayYmd: getTodayJakartaYmd(),
  });
}

function resolveStatusPeriodMetadataInput(
  targetStatus: string | null,
  validated: UpdateStatusMedisInput,
): {
  hasAnyMetadataKey: boolean;
  hasExplicitStartKey: boolean;
  hasExplicitCatatanKey: boolean;
  startYmd: string | null;
  estimasiSelesaiYmd: string | null;
  sumberKode: SumberTanggalKode | null;
  catatanStatus: string | null | undefined;
} {
  const hasExplicitCatatanKey = validated.catatan_status !== undefined;
  const catatanStatus =
    validated.catatan_status === undefined ? undefined : (validated.catatan_status ?? null);

  if (targetStatus === "Ibu Hamil") {
    const hasExplicitStartKey =
      validated.hpht !== undefined || validated.tanggal_mulai_efektif !== undefined;
    const startYmd =
      validated.hpht ?? validated.tanggal_mulai_efektif ?? null;
    const sumberKode: SumberTanggalKode | null = validated.hpht
      ? "MANUAL_HPHT"
      : validated.tanggal_mulai_efektif
        ? "MANUAL_TANGGAL_MULAI"
        : null;
    const estimasiSelesaiYmd = startYmd
      ? addCalendarDays(startYmd, DURASI_HAMIL_HARI)
      : null;
    return {
      hasAnyMetadataKey: hasExplicitStartKey || hasExplicitCatatanKey,
      hasExplicitStartKey,
      hasExplicitCatatanKey,
      startYmd,
      estimasiSelesaiYmd,
      sumberKode,
      catatanStatus,
    };
  }

  if (targetStatus === "Ibu Nifas" || targetStatus === "Ibu Menyusui") {
    const hasExplicitStartKey =
      validated.tanggal_bersalin !== undefined ||
      validated.tanggal_mulai_efektif !== undefined;
    const startYmd =
      validated.tanggal_bersalin ?? validated.tanggal_mulai_efektif ?? null;
    const sumberKode: SumberTanggalKode | null = validated.tanggal_bersalin
      ? "MANUAL_TANGGAL_BERSALIN"
      : validated.tanggal_mulai_efektif
        ? "MANUAL_TANGGAL_MULAI"
        : null;
    const estimasiSelesaiYmd = startYmd
      ? targetStatus === "Ibu Nifas"
        ? addCalendarDays(startYmd, DURASI_NIFAS_HARI)
        : addCalendarMonths(startYmd, MENYUSUI_LANJUTAN_BULAN)
      : null;
    return {
      hasAnyMetadataKey: hasExplicitStartKey || hasExplicitCatatanKey,
      hasExplicitStartKey,
      hasExplicitCatatanKey,
      startYmd,
      estimasiSelesaiYmd,
      sumberKode,
      catatanStatus,
    };
  }

  return {
    hasAnyMetadataKey: hasExplicitCatatanKey,
    hasExplicitStartKey: false,
    hasExplicitCatatanKey,
    startYmd: null,
    estimasiSelesaiYmd: null,
    sumberKode: null,
    catatanStatus,
  };
}

/**
 * Memperbarui status_medis warga — §1.17.
 *
 * Backend wajib:
 *   1. Mengambil data warga terkini di dalam transaksi atomik (jenis_kelamin, tanggal_lahir, status_keaktifan_warga).
 *   2. Menghitung usia terkini & menolak jika Meninggal, Pindah, atau sedang dalam antrean hari ini.
 *   3. Menerapkan superRefine: tolak jika laki-laki, usia < 10, ATAU usia ≥ 60, serta validasi lintas field tanggal.
 *      Untuk modul Bidan, syarat Perempuan usia 10–59 wajib berlaku termasuk saat reset ke null.
 *   4. Jika status berubah: simpan perubahan master_warga, siklus_reproduksi, snapshot bulan berjalan, dan riwayat_status_medis.
 *      Jika status sama tetapi metadata periode/catatan dikirim pada status aktif: perbarui periode aktif tanpa baris transisi duplikat.
 *   5. Jika aktor = "Bidan": jangan kirim notifikasi ke Bidan sendiri, cukup catat log aktivitas.
 *      Jika aktor = "Meja Pendaftaran": kirim notifikasi ke Bidan dan catat log aktivitas satu kali.
 */
export async function updateStatusMedis(
  id: number,
  payload: UpdateStatusMedisInput,
  options: UpdateStatusMedisOptions = {},
): Promise<WargaWithDerived> {
  const actorModule: StatusMedisActorModule = options.actorModule ?? "Meja Pendaftaran";

  const txResult = await prisma.$transaction(async (tx) => {
    const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });
    const rawWarga = await tx.master_warga.findUniqueOrThrow({ where: { id } });
    const warga = withDerived(rawWarga, undefined, aturanAktif);

    // Status keaktifan Meninggal dan Pindah terkunci dan tidak boleh diperbarui status medisnya.
    if (warga.status_keaktifan_warga === "Meninggal") {
      throw new Error("Status medis tidak dapat diperbarui untuk warga berstatus Meninggal.");
    }
    if (warga.status_keaktifan_warga === "Pindah") {
      throw new Error("Status medis tidak dapat diperbarui untuk warga berstatus Pindah.");
    }

    // Validasi ketat eligibility pada backend untuk modul Bidan (termasuk saat reset ke null).
    const ambangSm = getAmbangUsia(aturanAktif);
    if (actorModule === "Bidan") {
      if (warga.jenis_kelamin !== "Perempuan") {
        throw new Error(
          "Status medis hanya dapat diperbarui untuk warga berjenis kelamin Perempuan.",
        );
      }
      if (warga.usia < ambangSm.statusMedisMinTahun) {
        throw new Error(`Status medis tidak berlaku untuk warga berusia di bawah ${ambangSm.statusMedisMinTahun} tahun.`);
      }
      if (warga.usia > ambangSm.statusMedisMaxTahun) {
        throw new Error(`Status medis tidak berlaku untuk warga berusia ${ambangSm.lansiaMinTahun} tahun atau lebih.`);
      }
    }

    // Terapkan superRefine backend (§1.17) mengikuti aturan aktif + validasi tanggal lintas field
    const refinedSchema = createStatusMedisRefinedSchema(
      warga.jenis_kelamin,
      warga.usia,
      aturanAktif,
      warga.tanggal_lahir,
    );
    const validated = refinedSchema.parse(payload);

    // Validasi kunci antrean aktif/dilewati hari ini di dalam transaksi untuk mencegah race condition.
    const activeQueueMap = await getActiveQueueMapForWargaIds([id], tx);
    if (activeQueueMap.has(id)) {
      throw new Error(
        "Status medis tidak dapat diperbarui karena warga sedang berada dalam antrean hari ini.",
      );
    }

    const oldStatus = warga.status_medis ?? "NULL";
    const newStatus = validated.status_medis ?? "NULL";
    const meta = resolveStatusPeriodMetadataInput(
      validated.status_medis,
      validated,
    );

    const resolveActorSnapshot = async (): Promise<string> => {
      const explicit = options.namaAktorSnapshot?.trim() || "";
      if (explicit) return explicit;
      if (actorModule === "Bidan") {
        const activeBidan = await tx.bidan.findFirst({
          orderBy: { id: "asc" },
          select: { nama_bidan: true },
        });
        return activeBidan?.nama_bidan?.trim() || "Bidan Desa";
      }
      return "Petugas Meja Pendaftaran";
    };

    // Jika status medis baru sama dengan status saat ini:
    // - Bila tidak ada metadata periode / status adalah NULL → idempoten no-op.
    // - Bila status aktif (non-NULL) dan ada metadata periode/catatan → perbarui periode aktif
    //   tanpa membuat baris transisi duplikat yang menyesatkan di riwayat_status_medis.
    if (oldStatus === newStatus) {
      if (newStatus === "NULL" || !meta.hasAnyMetadataKey) {
        return {
          updated: warga,
          changed: false,
          metadataOnly: false,
          statusLamaText: oldStatus === "NULL" ? "Tidak ada" : oldStatus,
          statusBaruText: newStatus === "NULL" ? "Tidak ada" : newStatus,
          namaAktorSnapshot: "",
        };
      }

      const newestRow = await tx.riwayat_status_medis.findFirst({
        where: { warga_id: id },
        orderBy: [{ diperbarui_pada: "desc" }, { id: "desc" }],
      });

      let activeCycle = await tx.siklus_reproduksi.findFirst({
        where: { warga_id: id, is_active: true },
        orderBy: { created_at: "desc" },
      });

      let cycleUpdated = false;
      if (newStatus === "Ibu Hamil" && meta.hasExplicitStartKey) {
        const nextHpht = ymdToDbDate(meta.startYmd);
        const nextHpl = ymdToDbDate(meta.estimasiSelesaiYmd);
        if (!activeCycle) {
          if (meta.startYmd !== null) {
            activeCycle = await tx.siklus_reproduksi.create({
              data: {
                warga_id: id,
                is_active: true,
                hpht: nextHpht,
                hpl_estimasi: nextHpl,
              },
            });
            cycleUpdated = true;
          }
        } else {
          const prevHphtYmd = dbDateToYmd(activeCycle.hpht);
          if (prevHphtYmd !== meta.startYmd) {
            await tx.siklus_reproduksi.update({
              where: { id_sesi_kehamilan: activeCycle.id_sesi_kehamilan },
              data: { hpht: nextHpht, hpl_estimasi: nextHpl },
            });
            cycleUpdated = true;
          }
        }
      }

      const namaAktorSnapshot = await resolveActorSnapshot();
      let riwayatUpdated = false;

      if (newestRow && newestRow.status_medis_baru === rawWarga.status_medis) {
        const nextData: Prisma.riwayat_status_medisUpdateInput = {};
        if (meta.hasExplicitStartKey) {
          const prevStartYmd = dbDateToYmd(newestRow.tanggal_mulai_efektif);
          const prevEstYmd = dbDateToYmd(newestRow.estimasi_selesai);
          if (
            prevStartYmd !== meta.startYmd ||
            prevEstYmd !== meta.estimasiSelesaiYmd ||
            (newestRow.sumber_tanggal_mulai ?? null) !== meta.sumberKode
          ) {
            nextData.tanggal_mulai_efektif = ymdToDbDate(meta.startYmd);
            nextData.estimasi_selesai = ymdToDbDate(meta.estimasiSelesaiYmd);
            nextData.sumber_tanggal_mulai = meta.sumberKode;
          }
        }
        if (meta.hasExplicitCatatanKey) {
          const prevCatatan = newestRow.catatan_status ?? null;
          if (prevCatatan !== (meta.catatanStatus ?? null)) {
            nextData.catatan_status = meta.catatanStatus ?? null;
          }
        }

        if (Object.keys(nextData).length > 0) {
          await tx.riwayat_status_medis.update({
            where: { id: newestRow.id },
            data: nextData,
          });
          riwayatUpdated = true;
        }
      } else {
        // Warga lama yang belum memiliki baris riwayat sama sekali (pra-24 Des 2026):
        // buat 1 baris pencatatan periode awal tanpa memalsukan transisi status sebelumnya.
        await tx.riwayat_status_medis.create({
          data: {
            warga_id: id,
            status_medis_lama: null,
            status_medis_baru: rawWarga.status_medis,
            tanggal_mulai_efektif: ymdToDbDate(meta.startYmd),
            estimasi_selesai: ymdToDbDate(meta.estimasiSelesaiYmd),
            sumber_tanggal_mulai: meta.sumberKode ?? "REKAM_STATUS",
            catatan_status: meta.catatanStatus ?? null,
            diubah_oleh_modul: actorModule,
            nama_aktor_snapshot: namaAktorSnapshot,
          },
        });
        riwayatUpdated = true;
      }

      if (!cycleUpdated && !riwayatUpdated) {
        return {
          updated: warga,
          changed: false,
          metadataOnly: true,
          statusLamaText: oldStatus,
          statusBaruText: newStatus,
          namaAktorSnapshot: "",
        };
      }

      return {
        updated: warga,
        changed: true,
        metadataOnly: true,
        statusLamaText: oldStatus,
        statusBaruText: newStatus,
        namaAktorSnapshot,
      };
    }

    const transitionKey = `${oldStatus}_TO_${newStatus}`;

    // Matrix transition yang diperbolehkan (§21.2)
    const allowedTransitions: Record<string, { closePrevious: boolean, createNew: boolean }> = {
      "NULL_TO_Ibu Hamil": { closePrevious: true, createNew: true },
      "NULL_TO_Ibu Nifas": { closePrevious: true, createNew: true },
      "NULL_TO_Ibu Menyusui": { closePrevious: true, createNew: true },
      "Ibu Hamil_TO_Ibu Nifas": { closePrevious: false, createNew: false },
      "Ibu Hamil_TO_Ibu Menyusui": { closePrevious: false, createNew: false },
      "Ibu Hamil_TO_NULL": { closePrevious: true, createNew: false },
      "Ibu Nifas_TO_Ibu Menyusui": { closePrevious: false, createNew: false },
      "Ibu Nifas_TO_Ibu Hamil": { closePrevious: true, createNew: true },
      "Ibu Nifas_TO_NULL": { closePrevious: true, createNew: false },
      "Ibu Menyusui_TO_Ibu Nifas": { closePrevious: false, createNew: false },
      "Ibu Menyusui_TO_Ibu Hamil": { closePrevious: true, createNew: true },
      "Ibu Menyusui_TO_NULL": { closePrevious: true, createNew: false },
    };

    const action = allowedTransitions[transitionKey];
    if (!action) {
      throw new Error(`Transition terlarang: ${oldStatus} -> ${newStatus}`);
    }

    if (action.closePrevious) {
      await tx.siklus_reproduksi.updateMany({
        where: { warga_id: id, is_active: true },
        data: { is_active: false },
      });
    }

    if (action.createNew) {
      await tx.siklus_reproduksi.create({
        data: {
          warga_id: id,
          is_active: true,
          ...(newStatus === "Ibu Hamil" && meta.startYmd
            ? {
                hpht: ymdToDbDate(meta.startYmd),
                hpl_estimasi: ymdToDbDate(meta.estimasiSelesaiYmd),
              }
            : {}),
        },
      });
    } else if (newStatus !== "NULL") {
      // Pertahankan kesinambungan rantai siklus: jika belum ada siklus aktif (misal data historis), buatkan sesi aktif baru
      const existingActive = await tx.siklus_reproduksi.findFirst({
        where: { warga_id: id, is_active: true },
        orderBy: { created_at: "desc" },
        select: { id_sesi_kehamilan: true },
      });
      if (!existingActive) {
        await tx.siklus_reproduksi.create({
          data: {
            warga_id: id,
            is_active: true,
          },
        });
      }
    }

    // Jika transisi Ibu Nifas <-> Ibu Menyusui dan caller tidak mengirim tanggal_bersalin eksplisit,
    // warisi tanggal_bersalin valid dari episode sebelumnya dalam siklus aktif yang sama.
    let finalStartYmd = meta.startYmd;
    let finalEstimasiYmd = meta.estimasiSelesaiYmd;
    let finalSumberKode: SumberTanggalKode | null = meta.sumberKode;

    if (
      !meta.hasExplicitStartKey &&
      ((oldStatus === "Ibu Nifas" && newStatus === "Ibu Menyusui") ||
        (oldStatus === "Ibu Menyusui" && newStatus === "Ibu Nifas"))
    ) {
      const recentRows = await tx.riwayat_status_medis.findMany({
        where: { warga_id: id },
        orderBy: [{ diperbarui_pada: "desc" }, { id: "desc" }],
        take: 10,
        select: {
          status_medis_baru: true,
          sumber_tanggal_mulai: true,
          tanggal_mulai_efektif: true,
        },
      });
      // Ambil tanggal bersalin manual terakhir dalam rantai Nifas/Menyusui kontigu
      // (berhenti bila menemui NULL atau Ibu Hamil agar tidak mengambil persalinan lama).
      const todayYmdNow = getTodayJakartaYmd();
      for (const r of recentRows) {
        const st = normalizeStatusMedisLabel(r.status_medis_baru);
        if (st === null || st === "Ibu Hamil") break;
        const tgl = dbDateToYmd(r.tanggal_mulai_efektif);
        if (
          tgl &&
          r.sumber_tanggal_mulai === "MANUAL_TANGGAL_BERSALIN" &&
          tgl <= todayYmdNow
        ) {
          finalStartYmd = tgl;
          finalSumberKode = "MANUAL_TANGGAL_BERSALIN";
          finalEstimasiYmd =
            newStatus === "Ibu Nifas"
              ? addCalendarDays(tgl, DURASI_NIFAS_HARI)
              : addCalendarMonths(tgl, MENYUSUI_LANJUTAN_BULAN);
          break;
        }
      }
    }

    const nextStatusMedisEnum: status_medis | null =
      validated.status_medis != null
        ? (toPrismaStatusMedis[validated.status_medis] ?? (validated.status_medis as status_medis))
        : null;

    const row = await tx.master_warga.update({
      where: { id },
      data: {
        status_medis: nextStatusMedisEnum,
      },
    });

    // Tentukan snapshot aktor di server berdasarkan modul sesi
    const namaAktorSnapshot = await resolveActorSnapshot();

    // Rekam riwayat perubahan status medis secara atomik beserta metadata periode opsional
    await tx.riwayat_status_medis.create({
      data: {
        warga_id: id,
        status_medis_lama: rawWarga.status_medis,
        status_medis_baru: nextStatusMedisEnum,
        tanggal_mulai_efektif: ymdToDbDate(finalStartYmd),
        estimasi_selesai: ymdToDbDate(finalEstimasiYmd),
        sumber_tanggal_mulai: finalSumberKode,
        catatan_status: meta.catatanStatus ?? null,
        diubah_oleh_modul: actorModule,
        nama_aktor_snapshot: namaAktorSnapshot,
      },
    });

    // Sinkronisasi dinamis snapshot sasaran bulanan pada bulan berjalan (§4, §14)
    await sinkronkanSnapshotStatusMedisWarga(id, tx);

    // Notifikasi Perubahan Status Medis (_Spesifik/Pendaftaran_Pendaftaran.md §9, §9.1)
    // Anti self-notification: HANYA dikirim saat diubah oleh Meja Pendaftaran.
    // HTTP Web Push dikirim di luar transaksi setelah commit berhasil.
    const statusLamaText = oldStatus === "NULL" ? "Tidak ada" : oldStatus;
    const statusBaruText = newStatus === "NULL" ? "Tidak ada" : newStatus;
    const pushMessage =
      actorModule === "Meja Pendaftaran"
        ? `Meja pendaftaran mengganti status medis ${statusLamaText} bernama ${row.nama} ke status medis ${statusBaruText}`
        : null;
    if (pushMessage) {
      await kirimNotifikasiBidan(pushMessage, tx);
    }

    return {
      updated: withDerived(row, undefined, aturanAktif),
      changed: true,
      metadataOnly: false,
      statusLamaText,
      statusBaruText,
      namaAktorSnapshot,
      pushMessage,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  if (txResult.changed) {
    invalidateSasaranCache();
    await recordLogAktivitas({
      kategori_aktivitas: "Data Warga",
      jenis_ikon_status: txResult.metadataOnly ? "Info" : "Warning",
      nama_aktor_snapshot: txResult.namaAktorSnapshot,
      jabatan_aktor_snapshot: actorModule,
      deskripsi_aktivitas: txResult.metadataOnly
        ? `Memperbarui periode status medis ${txResult.statusBaruText} warga ${txResult.updated.nama}`
        : `Mengubah Status Medis warga ${txResult.updated.nama} dari ${txResult.statusLamaText} menjadi ${txResult.statusBaruText}`,
    });
    if ("pushMessage" in txResult && txResult.pushMessage) {
      void dispatchWebPushBidan(txResult.pushMessage);
    }
  }

  return txResult.updated;
}

// ─── Update Status Keaktifan ──────────────────────────────────────────────────

/**
 * Memperbarui status_keaktifan_warga dalam Atomic Transaction — §1.18, §1.19.
 *
 * Transition → MENINGGAL (§1.19):
 *   - status_medis di-reset ke NULL secara atomik.
 *   - tanggal_meninggal diisi dengan nilai dari payload.
 *   - tanggal_meninggal tidak boleh < tanggal_lahir (backend superRefine).
 *   - tanggal_meninggal tidak boleh > now (schema validation).
 *
 * Transition → AKTIF dari PINDAH (§1.18):
 *   - tanggal_meninggal di-reset ke NULL.
 *   - status_medis DIPERTAHANKAN (tidak diubah otomatis).
 *   - sasaran_individu efektif dihitung ulang berdasarkan kondisi canonical.
 *
 * Transition → PINDAH:
 *   - tanggal_meninggal tidak diubah (umumnya sudah NULL).
 *   - status_medis DIPERTAHANKAN.
 *
 * State SELESAI (Meninggal) → AKTIF:
 *   - tanggal_meninggal di-reset ke NULL (§1.19).
 *   - status_medis tetap NULL (tidak dikembalikan ke nilai sebelumnya, §1.19).
 */
export async function updateStatusKeaktifan(
  id: number,
  payload: UpdateStatusKeaktifanInput,
): Promise<WargaWithDerived> {
  const result = await prisma.$transaction(async (tx) => {
    // Ambil data warga terkini di dalam transaksi agar konsisten & atomik
    const warga = await tx.master_warga.findUniqueOrThrow({ where: { id } });

    // Validasi schema dasar + tanggal_meninggal vs tanggal_lahir (§1.19)
    const refinedSchema = createStatusKeaktifanRefinedSchema(warga.tanggal_lahir);
    const validated = refinedSchema.parse(payload);
    const targetStatus = validated.status_keaktifan_warga;

    let updateData: Parameters<typeof tx.master_warga.update>[0]["data"] = {
      status_keaktifan_warga:
        toPrismaStatusKeaktifan[targetStatus] ??
        (targetStatus as status_keaktifan_warga),
    };

    if (targetStatus === "Meninggal") {
      const tglMeninggal = new Date(validated.tanggal_meninggal!);

      // Atomic: isi tanggal_meninggal + reset status_medis → null (§1.19)
      updateData = {
        ...updateData,
        tanggal_meninggal: tglMeninggal,
        status_medis: null,
      };

      // Tutup siklus reproduksi aktif jika ada
      await tx.siklus_reproduksi.updateMany({
        where: { warga_id: id, is_active: true },
        data: { is_active: false },
      });

      // Catat baris penutup pada riwayat_status_medis bila warga sebelumnya memiliki status medis aktif
      if (warga.status_medis !== null) {
        const activeBidan = await tx.bidan.findFirst({
          orderBy: { id: "asc" },
          select: { nama_bidan: true },
        });
        const namaAktorSnapshot = activeBidan?.nama_bidan?.trim() || "Bidan Desa";

        await tx.riwayat_status_medis.create({
          data: {
            warga_id: id,
            status_medis_lama: warga.status_medis,
            status_medis_baru: null,
            diubah_oleh_modul: "Bidan",
            nama_aktor_snapshot: namaAktorSnapshot,
            diperbarui_pada: tglMeninggal,
            sumber_tanggal_mulai: "PENUTUP_MENINGGAL",
            catatan_status: "Status medis ditutup otomatis karena warga berstatus Meninggal.",
          },
        });
      }
    } else if (targetStatus === "Aktif") {
      // Transition Pindah→Aktif atau Meninggal→Aktif:
      // reset tanggal_meninggal → null (§1.18, §1.19).
      // status_medis: dipertahankan (Pindah→Aktif) atau tetap null (Meninggal→Aktif).
      // Karena status_medis sudah di-null saat masuk Meninggal,
      // tidak perlu logika pembeda — cukup reset tanggal_meninggal.
      updateData = {
        ...updateData,
        tanggal_meninggal: null,
      };
    }
    // Transition → Pindah: tidak mengubah tanggal_meninggal atau status_medis.

    const row = await tx.master_warga.update({
      where: { id },
      data: updateData,
    });

    // Snapshot tambahan untuk warga pindahan (Pindah → Aktif) setelah tanggal 1
    // (§4.8, §4.9). Dibuat atomik dalam transaksi yang sama; perubahan
    // status_keaktifan_warga menjadi representasi resmi event warga pindahan.
    if (targetStatus === "Aktif") {
      await buatSnapshotWarga(id, tx);
    }

    const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });
    return withDerived(row, undefined, aturanAktif);
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  invalidateSasaranCache();
  return result;
}

// ─── Import Warga Engine (§12–§22, §24.2) ────────────────────────────────────

/**
 * Ekstraksi nilai sel Excel menjadi string bersih.
 */
function getCellStringValue(cell: ExcelJS.Cell | undefined): string {
  if (!cell) return "";
  const val = cell.value;
  if (val === null || val === undefined) return "";
  if (typeof val === "string") return val.trim();
  if (typeof val === "number") return String(val).trim();
  if (typeof val === "boolean") return String(val);
  if (val instanceof Date) {
    const y = val.getFullYear();
    const m = String(val.getMonth() + 1).padStart(2, "0");
    const d = String(val.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof val === "object") {
    if ("text" in val && typeof (val as { text: unknown }).text === "string") {
      return (val as { text: string }).text.trim();
    }
    if ("result" in val && (val as { result: unknown }).result !== undefined) {
      return String((val as { result: unknown }).result).trim();
    }
  }
  return String(val).trim();
}

/**
 * Ekstraksi tanggal kalender YYYY-MM-DD dari sel Excel.
 */
function getCellDateString(cell: ExcelJS.Cell | undefined): string {
  if (!cell) return "";
  let val = cell.value;
  if (!val) return "";

  // Dukung cell formula yang menghasilkan objek Date
  if (
    typeof val === "object" &&
    !(val instanceof Date) &&
    "result" in val &&
    (val as { result: unknown }).result instanceof Date
  ) {
    val = (val as { result: Date }).result;
  }

  if (val instanceof Date) {
    if (isNaN(val.getTime())) return "";
    // Objek Date dari ExcelJS disimpan dalam basis UTC (00:00:00.000Z).
    // Hindari getFullYear/getMonth/getDate waktu lokal server yang bergeser mundur
    // 1 hari jika server berada di zona waktu barat (misalnya UTC-5 / UTC-8).
    // Gunakan standar zona waktu UTC / Asia/Jakarta (WIB) secara konsisten.
    if (
      val.getUTCHours() === 0 &&
      val.getUTCMinutes() === 0 &&
      val.getUTCSeconds() === 0
    ) {
      const y = val.getUTCFullYear();
      const m = String(val.getUTCMonth() + 1).padStart(2, "0");
      const d = String(val.getUTCDate()).padStart(2, "0");
      return `${y}-${m}-${d}`;
    }

    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Jakarta",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(val);
  }
  const str = getCellStringValue(cell);
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return str;
  }
  // Format DD/MM/YYYY atau DD-MM-YYYY
  const matchDmy = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (matchDmy && matchDmy[1] && matchDmy[2] && matchDmy[3]) {
    const d = matchDmy[1].padStart(2, "0");
    const m = matchDmy[2].padStart(2, "0");
    const y = matchDmy[3];
    return `${y}-${m}-${d}`;
  }
  return str;
}

/**
 * Mengembalikan tanggal hari ini pada timezone Asia/Jakarta dalam format YYYY-MM-DD (§1.5).
 */
function getTodayJakartaString(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

/**
 * Parser dan Validator Berkas Excel Import Warga (§12.1, §12.2, §13, §14, §15, §16, §17, §18, §19, §20, §21, §22).
 *
 * Menerapkan prinsip All-or-Nothing:
 * - Apabila terdapat satu saja kesalahan (format, kolom wajib, duplikasi NIK file/DB, batas ukuran/jumlah),
 *   isValid di-set false dan seluruh kesalahan dikumpulkan untuk penandaan pada sel/baris preview.
 */
export async function parseAndValidateImportExcel(
  buffer: Buffer,
  filename = "Import_Warga.xlsx",
  tx: { master_warga: { findMany: typeof prisma.master_warga.findMany } } = prisma,
): Promise<ImportWargaValidationResult> {
  const sizeBytes = buffer.byteLength || buffer.length || 0;

  // §12.1 Batas ukuran file 5 MB
  if (sizeBytes > MAX_IMPORT_FILE_SIZE_BYTES) {
    return {
      isValid: false,
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      rows: [],
      errors: [
        {
          rowNumber: 0,
          field: "file",
          message: "Ukuran file melebihi batas maksimal 5 MB.",
          severity: "danger",
        },
      ],
      fileStats: { filename, sizeBytes, rowCount: 0 },
    };
  }

  // §12.1 Format file harus .xlsx
  if (filename && !filename.toLowerCase().endsWith(".xlsx")) {
    return {
      isValid: false,
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      rows: [],
      errors: [
        {
          rowNumber: 0,
          field: "file",
          message: "Format file tidak valid. Hanya berkas berformat .xlsx yang diterima.",
          severity: "danger",
        },
      ],
      fileStats: { filename, sizeBytes, rowCount: 0 },
    };
  }

  // Inspeksi keamanan struktur ZIP Central Directory untuk mencegah zip bomb sebelum parsing
  const zipSafety = inspectXlsxZipSafety(buffer);
  if (!zipSafety.ok) {
    return {
      isValid: false,
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      rows: [],
      errors: [
        {
          rowNumber: 0,
          field: "file",
          message: zipSafety.message,
          severity: "danger",
        },
      ],
      fileStats: { filename, sizeBytes, rowCount: 0 },
    };
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as ExcelJS.Buffer);
  } catch {
    return {
      isValid: false,
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      rows: [],
      errors: [
        {
          rowNumber: 0,
          field: "file",
          message: "File Excel tidak dapat dibaca atau berkas rusak. Pastikan file berformat .xlsx yang valid.",
          severity: "danger",
        },
      ],
      fileStats: { filename, sizeBytes, rowCount: 0 },
    };
  }

  const worksheet = workbook.worksheets[0];
  if (!worksheet) {
    return {
      isValid: false,
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      rows: [],
      errors: [
        {
          rowNumber: 0,
          field: "file",
          message: "File Excel tidak memiliki lembar kerja (worksheet).",
          severity: "danger",
        },
      ],
      fileStats: { filename, sizeBytes, rowCount: 0 },
    };
  }

  // Verifikasi Baris Header ke-1 (§11.3) menggunakan Map agar aman dari prototype pollution
  const headerRow = worksheet.getRow(1);
  const columnMap = new Map<string, number>();
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const rawVal = getCellStringValue(cell).toLowerCase().trim();
    if (rawVal) {
      columnMap.set(rawVal, colNumber);
      const normalized = rawVal.replace(/[\s\-/]+/g, "_");
      columnMap.set(normalized, colNumber);
    }
  });

  const missingHeaders = IMPORT_WARGA_EXPECTED_HEADERS.filter(
    (h) => h !== "sasaran_individu" && h !== "alamat" && !columnMap.has(h),
  );

  if (missingHeaders.length > 0) {
    return {
      isValid: false,
      totalRows: 0,
      validCount: 0,
      errorCount: missingHeaders.length,
      rows: [],
      errors: missingHeaders.map((col) => ({
        rowNumber: 1,
        field: col,
        message: `Kolom wajib '${col}' tidak ditemukan pada baris header file template.`,
        severity: "danger",
      })),
      fileStats: { filename, sizeBytes, rowCount: 0 },
    };
  }

  // Kumpulkan baris data (mulai baris ke-2) dengan penghentian dini saat melebihi batas baris
  interface RawExtractedRow {
    rowNumber: number;
    data: Record<string, string>;
  }

  const extractedRows: RawExtractedRow[] = [];
  const maxRowsInSheet = worksheet.rowCount || 0;
  let exceededRowLimit = false;

  for (let r = 2; r <= maxRowsInSheet; r++) {
    const row = worksheet.getRow(r);
    // Periksa apakah baris memiliki sel berisi
    let hasAnyValue = false;
    const rowData: Record<string, string> = {};

    for (const header of IMPORT_WARGA_EXPECTED_HEADERS) {
      const colIdx = columnMap.get(header);
      if (colIdx) {
        const cell = row.getCell(colIdx);
        const cellVal =
          header === "tanggal_lahir"
            ? getCellDateString(cell)
            : getCellStringValue(cell);
        if (cellVal !== "") {
          hasAnyValue = true;
        }
        rowData[header] = cellVal;
      } else {
        rowData[header] = "";
      }
    }

    if (hasAnyValue) {
      extractedRows.push({
        rowNumber: r,
        data: rowData,
      });
      if (extractedRows.length > MAX_IMPORT_DATA_ROWS) {
        exceededRowLimit = true;
        break;
      }
    }
  }

  // §12.1 Validasi batas jumlah baris
  if (extractedRows.length === 0) {
    return {
      isValid: false,
      totalRows: 0,
      validCount: 0,
      errorCount: 1,
      rows: [],
      errors: [
        {
          rowNumber: 0,
          field: "file",
          message: "File Excel tidak berisi data warga untuk diimport.",
          severity: "danger",
        },
      ],
      fileStats: { filename, sizeBytes, rowCount: 0 },
    };
  }

  if (exceededRowLimit || extractedRows.length > MAX_IMPORT_DATA_ROWS) {
    return {
      isValid: false,
      totalRows: extractedRows.length,
      validCount: 0,
      errorCount: 1,
      rows: [],
      errors: [
        {
          rowNumber: 0,
          field: "file",
          message: `Jumlah data melebihi batas maksimal ${MAX_IMPORT_DATA_ROWS.toLocaleString("id-ID")} data.`,
          severity: "danger",
        },
      ],
      fileStats: { filename, sizeBytes, rowCount: extractedRows.length },
    };
  }

  const allErrors: ImportWargaErrorDetail[] = [];
  const previewRows: ImportWargaPreviewRow[] = [];
  const todayStr = getTodayJakartaString();
  const [aturanAktif, wilayahOpts] = await Promise.all([
    getAturanStatusUsiaAktif(),
    getWilayahOptions({ includeHistorical: false }),
  ]);
  const rwMasterMap = new Map(
    wilayahOpts.rw_list.map((item) => [item.kode_rw, item]),
  );
  const enforceMasterWilayah = !wilayahOpts.menggunakan_default_fallback;

  // 1. Validasi struktur per baris dengan Zod
  for (const { rowNumber, data } of extractedRows) {
    const rowErrors: ImportWargaErrorDetail[] = [];

    const parsedZod = importWargaRowSchema.safeParse({
      nama: data.nama,
      nik: data.nik,
      jenis_kelamin: data.jenis_kelamin,
      rt_rw: data.rt_rw,
      domisili: data.domisili || "Warga Asli",
      no_kk: data.no_kk,
      tanggal_lahir: data.tanggal_lahir,
      status_keluarga: data.status_keluarga,
      status_keaktifan_warga: data.status_keaktifan_warga,
      status_pernikahan: data.status_pernikahan,
      no_hp: data.no_hp || null,
      nama_ayah: data.nama_ayah || null,
      nama_ibu: data.nama_ibu || null,
      nama_pasangan: data.nama_pasangan || null,
      alamat: data.alamat || null,
      sasaran_individu: null,
    });

    if (!parsedZod.success) {
      for (const issue of parsedZod.error.issues) {
        const fieldName = String(issue.path[0] || "umum");
        const errDetail: ImportWargaErrorDetail = {
          rowNumber,
          field: fieldName,
          value: data[fieldName] || null,
          message: issue.message,
          severity: "danger", // Format tidak valid / kolom wajib kosong (§13.3)
        };
        rowErrors.push(errDetail);
        allErrors.push(errDetail);
      }
    } else if (enforceMasterWilayah) {
      const parsedWilayah = parseRtRwParts(parsedZod.data.rt_rw);
      if (parsedWilayah.rt && parsedWilayah.rw) {
        const rwEntry = rwMasterMap.get(parsedWilayah.rw);
        if (!rwEntry) {
          const errDetail: ImportWargaErrorDetail = {
            rowNumber,
            field: "rt_rw",
            value: data.rt_rw || null,
            message: `RW ${parsedWilayah.rw} belum terdaftar pada pengelolaan RT/RW.`,
            severity: "danger",
          };
          rowErrors.push(errDetail);
          allErrors.push(errDetail);
        } else if (!rwEntry.is_active) {
          const errDetail: ImportWargaErrorDetail = {
            rowNumber,
            field: "rt_rw",
            value: data.rt_rw || null,
            message: `RW ${parsedWilayah.rw} sedang dinonaktifkan.`,
            severity: "danger",
          };
          rowErrors.push(errDetail);
          allErrors.push(errDetail);
        } else {
          const rtEntry = rwEntry.daftar_rt.find(
            (r) => r.kode_rt === parsedWilayah.rt,
          );
          if (rtEntry && !rtEntry.is_active) {
            const errDetail: ImportWargaErrorDetail = {
              rowNumber,
              field: "rt_rw",
              value: data.rt_rw || null,
              message: `RT ${parsedWilayah.rt}/RW ${parsedWilayah.rw} sedang dinonaktifkan.`,
              severity: "danger",
            };
            rowErrors.push(errDetail);
            allErrors.push(errDetail);
          }
        }
      }
    }

    // Perhitungan otomatis Derived Attribute sasaran_individu (§20.2, §20.3)
    let derivedSasaran = "-";
    let usia: number | undefined = undefined;
    let usiaBulan: number | undefined = undefined;

    if (
      data.tanggal_lahir &&
      isValidCalendarDate(data.tanggal_lahir) &&
      data.tanggal_lahir <= todayStr
    ) {
      try {
        const derived = hitungDerivedWarga(
          new Date(data.tanggal_lahir),
          null,
          null,
          data.jenis_kelamin || "Laki-Laki",
          aturanAktif,
        );
        derivedSasaran = derived.sasaran_individu;
        usia = derived.usia;
        usiaBulan = derived.usia_bulan;
      } catch {
        // Abaikan error derivasi jika tanggal tidak valid
      }
    }

    previewRows.push({
      rowNumber,
      nama: data.nama || "",
      nik: data.nik || "",
      jenis_kelamin: data.jenis_kelamin || "",
      rt_rw: data.rt_rw || "",
      domisili: data.domisili || "Warga Asli",
      no_kk: data.no_kk || "",
      tanggal_lahir: data.tanggal_lahir || "",
      status_keluarga: data.status_keluarga || "",
      sasaran_individu: derivedSasaran,
      status_keaktifan_warga: data.status_keaktifan_warga || "",
      status_pernikahan: data.status_pernikahan || "",
      no_hp: data.no_hp || null,
      nama_ayah: data.nama_ayah || null,
      nama_ibu: data.nama_ibu || null,
      nama_pasangan: data.nama_pasangan || null,
      alamat: data.alamat || null,
      usia,
      usia_bulan: usiaBulan,
      errors: rowErrors,
      isValid: rowErrors.length === 0,
    });
  }

  // 2. Validasi Keunikan NIK dalam File Excel yang sama (§14.1, §14.2)
  const nikOccurrences = new Map<string, number[]>();
  for (const row of previewRows) {
    const cleanNik = row.nik.trim();
    if (cleanNik.length === 16 && /^\d{16}$/.test(cleanNik)) {
      const existingRows = nikOccurrences.get(cleanNik) || [];
      existingRows.push(row.rowNumber);
      nikOccurrences.set(cleanNik, existingRows);
    }
  }

  for (const [nik, rowNums] of nikOccurrences.entries()) {
    if (rowNums.length > 1) {
      for (const rNum of rowNums) {
        const row = previewRows.find((r) => r.rowNumber === rNum);
        if (row) {
          const errDetail: ImportWargaErrorDetail = {
            rowNumber: rNum,
            field: "nik",
            value: nik,
            message: "Duplikat — NIK ganda dalam file",
            severity: "warning", // §13.3 Kuning untuk duplikat
          };
          row.errors.push(errDetail);
          row.isValid = false;
          allErrors.push(errDetail);
        }
      }
    }
  }

  // 3. Validasi Keunikan NIK terhadap Database (§14.1, §14.2, §14.4)
  const distinctNiks = Array.from(nikOccurrences.keys());
  if (distinctNiks.length > 0) {
    const dbNikSet = new Set<string>();
    for (let i = 0; i < distinctNiks.length; i += IMPORT_DB_BATCH_SIZE) {
      const chunk = distinctNiks.slice(i, i + IMPORT_DB_BATCH_SIZE);
      const existingInDb = await tx.master_warga.findMany({
        where: {
          nik: { in: chunk },
        },
        select: { nik: true },
      });
      for (const w of existingInDb) {
        dbNikSet.add(w.nik);
      }
    }

    for (const row of previewRows) {
      const cleanNik = row.nik.trim();
      if (dbNikSet.has(cleanNik)) {
        const errDetail: ImportWargaErrorDetail = {
          rowNumber: row.rowNumber,
          field: "nik",
          value: cleanNik,
          message: "Duplikat — sudah terdaftar", // §13.3, §14.4
          severity: "warning", // §13.3 Kuning untuk duplikat
        };
        row.errors.push(errDetail);
        row.isValid = false;
        allErrors.push(errDetail);
      }
    }
  }

  // 4. Otomatisasi Relasi Keluarga (Smart Auto-fill) pada No KK yang sama
  await autoFillRelasiImportWarga(previewRows, tx);

  // Evaluasi status akhir baris
  for (const row of previewRows) {
    row.isValid = row.errors.length === 0;
  }

  const validCount = previewRows.filter((r) => r.isValid).length;
  const isValid = allErrors.length === 0;

  return {
    isValid,
    totalRows: previewRows.length,
    validCount,
    errorCount: allErrors.length,
    rows: previewRows,
    errors: allErrors,
    fileStats: {
      filename,
      sizeBytes,
      rowCount: previewRows.length,
    },
  };
}

/**
 * Ukuran batch untuk eksekusi kueri massal di dalam satu transaksi atomik.
 * Nilai 500 menjaga jumlah parameter per query jauh di bawah batas PostgreSQL (< 7.000 parameter),
 * mengurangi alokasi memori, dan mencegah transaction timeout.
 */
export const IMPORT_DB_BATCH_SIZE = 500;

/**
 * Subset kolom master_warga untuk pembuatan snapshot bulanan.
 */
export type WargaRowForSnapshot = {
  id: number;
  nama: string;
  jenis_kelamin: string | jenis_kelamin;
  tanggal_lahir: Date;
  no_kk: string;
  nama_pasangan: string | null;
  nama_ayah: string | null;
  nama_ibu: string | null;
  rt_rw: string;
  status_medis: string | status_medis | null;
  status_keaktifan_warga: string | status_keaktifan_warga;
  tanggal_meninggal: Date | null;
};

/**
 * Membuat snapshot untuk sekumpulan warga secara batch dalam satu transaksi atomik yang sama (§4.8, §4.9).
 *
 * Menerapkan prinsip All-or-Nothing:
 * - Dijalankan pada Prisma TransactionClient (tx) yang sama dengan transaksi impor warga.
 * - Membagi kueri createMany ke dalam batch berukuran aman (IMPORT_DB_BATCH_SIZE = 500)
 *   untuk mencegah query parameter bloat dan timeout pada PostgreSQL.
 * - Menggunakan caching refDate hari ini untuk menghindari pemanggilan berulang Intl.DateTimeFormat
 *   pada ribuan baris data warga yang masih hidup.
 * - Apabila terjadi kesalahan pada batch mana pun, seluruh transaksi di-rollback secara otomatis.
 */
export async function buatSnapshotWargaBatch(
  wargas: WargaRowForSnapshot[],
  tx: { snapshot_sasaran_bulanan: { createMany: typeof prisma.snapshot_sasaran_bulanan.createMany } },
): Promise<void> {
  if (!wargas || wargas.length === 0) return;

  const now = new Date();
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const year = parseInt(parts.find((p) => p.type === "year")!.value, 10);
  const month = parseInt(parts.find((p) => p.type === "month")!.value, 10);
  const bulanTahun = new Date(Date.UTC(year, month - 1, 1));

  // Caching reference date hari ini untuk warga yang hidup (menghindari ribuan instansiasi Intl)
  const cachedTodayRef = getRefDate(null);
  const aturanAktif = await getAturanStatusUsiaAktif({
    db: tx as unknown as Prisma.TransactionClient,
  });

  const dataSnapshot: Prisma.snapshot_sasaran_bulananCreateManyInput[] = wargas.map((w) => {
    const jenisKelaminLabel =
      w.jenis_kelamin === "PEREMPUAN" || w.jenis_kelamin === "Perempuan"
        ? "Perempuan"
        : "Laki-laki";
    const statusMedisLabel = w.status_medis
      ? (fromPrismaStatusMedis[w.status_medis] ?? (w.status_medis as string))
      : null;

    const refDate = w.tanggal_meninggal ? getRefDate(w.tanggal_meninggal) : cachedTodayRef;
    const usia = hitungUsia(w.tanggal_lahir, refDate);
    const usia_bulan = hitungUsiaBulan(w.tanggal_lahir, refDate);
    const sasaran_individu = hitungSasaranIndividu(
      usia_bulan,
      usia,
      statusMedisLabel,
      jenisKelaminLabel,
      aturanAktif,
    );

    return {
      warga_id: w.id,
      bulan_tahun: bulanTahun,
      status_keaktifan_snapshot: w.status_keaktifan_warga as Prisma.snapshot_sasaran_bulananCreateManyInput["status_keaktifan_snapshot"],
      sasaran_individu_snapshot: sasaran_individu,
      status_medis_snapshot: (w.status_medis ?? null) as Prisma.snapshot_sasaran_bulananCreateManyInput["status_medis_snapshot"],
      rt_rw_snapshot: w.rt_rw,
      nama_snapshot: w.nama,
      jenis_kelamin_snapshot: w.jenis_kelamin as Prisma.snapshot_sasaran_bulananCreateManyInput["jenis_kelamin_snapshot"],
      tanggal_lahir_snapshot: w.tanggal_lahir,
      no_kk_snapshot: w.no_kk,
      nama_pasangan_snapshot: w.nama_pasangan,
      nama_ayah_snapshot: w.nama_ayah,
      nama_ibu_snapshot: w.nama_ibu,
    };
  });

  // Eksekusi batching kueri createMany di dalam transaksi atomik yang sama
  for (let i = 0; i < dataSnapshot.length; i += IMPORT_DB_BATCH_SIZE) {
    const chunk = dataSnapshot.slice(i, i + IMPORT_DB_BATCH_SIZE);
    await tx.snapshot_sasaran_bulanan.createMany({
      data: chunk,
      skipDuplicates: true,
    });
  }
}

/**
 * Eksekusi Penyimpanan Import Warga dalam Atomic Transaction PostgreSQL (§13.4, §16.2, §24.2).
 *
 * Menerapkan prinsip All-or-Nothing:
 * - Mengunci dan memverifikasi keunikan seluruh NIK dalam transaksi sebelum commit.
 * - Mengembalikan rollback penuh jika terdapat satu saja kegagalan.
 * - Menggunakan kueri batching (chunk size 500) di dalam transaksi atomik yang sama
 *   agar tidak terjadi bottleneck parameter kueri dan transaction timeout pada volume data besar.
 * - Batas waktu transaksi disesuaikan secara aman (timeout: 300.000 ms, maxWait: 30.000 ms).
 * - Membuat record master_warga (status_medis: null), snapshot bulanan, dan notifikasi bidan.
 */
export async function executeImportWarga(
  rows: ImportWargaRowInput[],
): Promise<{ success: boolean; count: number; message?: string }> {
  if (!rows || rows.length === 0) {
    throw new Error("Tidak ada data warga untuk diimport.");
  }
  if (rows.length > MAX_IMPORT_DATA_ROWS) {
    throw new Error(
      `Jumlah data melebihi batas maksimal ${MAX_IMPORT_DATA_ROWS} data.`,
    );
  }

  // Pre-validasi schema Zod pada setiap baris — gunakan hasil tersanitasi res.data
  const validatedRows: ImportWargaRowInput[] = [];
  for (let i = 0; i < rows.length; i++) {
    const res = importWargaRowSchema.safeParse(rows[i]);
    if (!res.success) {
      throw new Error(
        `Baris ${i + 2}: ${res.error.errors[0]?.message || "Data baris tidak valid."}`,
      );
    }
    validatedRows.push(res.data);
  }

  // Cek duplikasi NIK internal batch
  const nikCounts = new Map<string, number>();
  for (const r of validatedRows) {
    const cleanNik = r.nik.trim();
    nikCounts.set(cleanNik, (nikCounts.get(cleanNik) || 0) + 1);
  }
  for (const [nik, count] of nikCounts.entries()) {
    if (count > 1) {
      throw new Error(`NIK ${nik} memiliki duplikasi dalam file.`);
    }
  }

  // Atomic PostgreSQL Transaction (§16.2, §24.2)
  const result = await prisma.$transaction(
    async (tx) => {
      // 0. Validasi keaktifan seluruh pasangan RT/RW unik terhadap master wilayah aktif
      const uniqueRtRw = new Set(validatedRows.map((r) => r.rt_rw.trim()));
      for (const rtRwPair of uniqueRtRw) {
        await assertRtRwSelectable(rtRwPair, { db: tx });
      }

      // 1. Cek duplikasi NIK terhadap database secara batch
      const allNiks = validatedRows.map((r) => r.nik.trim());
      for (let i = 0; i < allNiks.length; i += IMPORT_DB_BATCH_SIZE) {
        const nikChunk = allNiks.slice(i, i + IMPORT_DB_BATCH_SIZE);
        const existingInDb = await tx.master_warga.findFirst({
          where: { nik: { in: nikChunk } },
          select: { nik: true },
        });

        if (existingInDb) {
          throw new Error(
            `Gagal import: NIK ${existingInDb.nik} sudah terdaftar di database.`,
          );
        }
      }

      // 2. Otomatisasi Relasi Keluarga (Smart Auto-fill) untuk baris yang belum terisi
      await autoFillRelasiImportWarga(validatedRows, tx);

      // 3. Petakan record ke format prisma
      const recordsToInsert = validatedRows.map((r) => ({
        nik: r.nik.trim(),
        nama: r.nama.trim(),
        jenis_kelamin:
          toPrismaJenisKelamin[r.jenis_kelamin] ??
          (r.jenis_kelamin as jenis_kelamin),
        tanggal_lahir: new Date(r.tanggal_lahir),
        no_kk: r.no_kk.trim(),
        status_keluarga:
          toPrismaStatusKeluarga[r.status_keluarga] ??
          (r.status_keluarga as status_keluarga),
        status_pernikahan:
          toPrismaStatusPernikahan[r.status_pernikahan] ??
          (r.status_pernikahan as status_pernikahan),
        nama_pasangan: sanitizeRelasi(r.nama_pasangan),
        nama_ayah: sanitizeRelasi(r.nama_ayah),
        nama_ibu: sanitizeRelasi(r.nama_ibu),
        rt_rw: r.rt_rw.trim(),
        domisili: toPrismaDomisili[r.domisili ?? "Warga Asli"] ?? "WARGA_ASLI",
        alamat: r.alamat?.trim() || null,
        no_hp: r.no_hp?.trim() || null,
        status_medis: null, // §22.1 Import awal: null
        status_keaktifan_warga:
          toPrismaStatusKeaktifan[r.status_keaktifan_warga] ??
          (r.status_keaktifan_warga as status_keaktifan_warga),
      }));

      // 3. Batching kueri createManyAndReturn di dalam transaksi atomik yang sama
      const createdRecords: Array<{
        id: number;
        nama: string;
        jenis_kelamin: jenis_kelamin;
        tanggal_lahir: Date;
        no_kk: string;
        nama_pasangan: string | null;
        nama_ayah: string | null;
        nama_ibu: string | null;
        rt_rw: string;
        status_medis: status_medis | null;
        status_keaktifan_warga: status_keaktifan_warga;
        tanggal_meninggal: Date | null;
      }> = [];

      for (let i = 0; i < recordsToInsert.length; i += IMPORT_DB_BATCH_SIZE) {
        const batch = recordsToInsert.slice(i, i + IMPORT_DB_BATCH_SIZE);
        const createdChunk = await tx.master_warga.createManyAndReturn({
          data: batch,
          select: {
            id: true,
            nama: true,
            jenis_kelamin: true,
            tanggal_lahir: true,
            no_kk: true,
            nama_pasangan: true,
            nama_ayah: true,
            nama_ibu: true,
            rt_rw: true,
            status_medis: true,
            status_keaktifan_warga: true,
            tanggal_meninggal: true,
          },
        });
        createdRecords.push(...createdChunk);
      }

      // 4. Snapshot tambahan untuk seluruh warga baru secara batch di dalam transaksi atomik yang sama (§4.8, §4.9)
      await buatSnapshotWargaBatch(createdRecords, tx);

      // 5. Event Notifikasi Modul Bidan: Import Warga Berhasil (push HTTP dikirim setelah commit)
      const pushMessage = `Import warga berhasil: ${createdRecords.length} warga baru ditambahkan`;
      await kirimNotifikasiBidan(pushMessage, tx);

      return {
        success: true,
        count: createdRecords.length,
        pushMessage,
      };
    },
    {
      maxWait: 30000,
      timeout: 300000,
    },
  );

  invalidateSasaranCache();
  void dispatchWebPushBidan(result.pushMessage);
  return { success: result.success, count: result.count };
}

/**
 * Fungsi importWarga — alias resmi dari executeImportWarga (§13.4, §16.2, §24.2).
 */
export const importWarga = executeImportWarga;

