import "server-only";

import {
  Prisma,
  jenis_ikon_status,
  kategori_aktivitas,
  status_antrean,
  status_medis,
} from "@prisma/client";

import prisma from "@/lib/prisma";
import { getFormYangDiizinkanUntukMeja } from "@/lib/skrining";
import { hitungDerivedWarga, hitungStatusUsia } from "@/lib/usia";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";
import { getOperationalDate } from "@/server/queue";
import type { JarakAnakOption } from "@/lib/validations/k2-ibu-hamil";
import {
  CARA_PERSALINAN_OPTIONS,
  type CaraPersalinanOption,
  type IdentitasData1xPersalinanInput,
} from "@/lib/validations/k2-ibu-nifas-menyusui";
import {
  isDataAwalHistorisBlok,
  type K2AnakRemajaRiwayatPerilakuData,
  type K2BayiBalitaAprasDataAwal,
  type K2IbuHamilDataAwal,
  type K2IbuNifasMenyusuiDataAwal,
  type K3RiwayatPerilakuData,
  type RiwayatDataAwalBlok,
  type RiwayatDataAwalPatchInput,
  type RiwayatDataAwalSavedPayload,
} from "@/lib/validations/riwayat-data-awal";

type DbClient = Prisma.TransactionClient | typeof prisma;

export const PESAN_SESI_ANTREAN_TIDAK_AKTIF =
  "Perubahan riwayat atau data awal tidak dapat disimpan karena sesi antrean sudah selesai, tidak aktif, atau berganti hari. Silakan kembali ke Dashboard untuk memeriksa antrean aktif hari ini.";

export class RiwayatDataAwalConflictError extends Error {
  readonly status = 409;
  constructor(message: string) {
    super(message);
    this.name = "RiwayatDataAwalConflictError";
  }
}

export class RiwayatDataAwalForbiddenError extends Error {
  readonly status = 403;
  constructor(message: string) {
    super(message);
    this.name = "RiwayatDataAwalForbiddenError";
  }
}

// ─── Helper Parsing JSONB / Fallback Aman ────────────────────────────────────

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function asStringArrayOrNull(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  if (!value.every((v) => typeof v === "string")) return null;
  return [...value];
}

function asFiniteNumberOrNull(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function asNonEmptyStringOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function asIsoDateYmdOrNull(value: unknown): string | null {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return null;
    if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString().slice(0, 10);
    }
  }
  return null;
}

function parseK3ProfileJson(raw: unknown): {
  riwayatKeluargaPenyakit: string[] | null;
  riwayatDiriSendiri: string[] | null;
  perilakuBerisikoDiriSendiri: string[] | null;
  hasAny: boolean;
} {
  const rec = asRecord(raw);
  if (!rec) {
    return {
      riwayatKeluargaPenyakit: null,
      riwayatDiriSendiri: null,
      perilakuBerisikoDiriSendiri: null,
      hasAny: false,
    };
  }
  const rkp = asStringArrayOrNull(rec["riwayat_keluarga_penyakit"]);
  const rds = asStringArrayOrNull(rec["riwayat_diri_sendiri"]);
  const pbd = asStringArrayOrNull(rec["perilaku_berisiko_diri_sendiri"]);
  return {
    riwayatKeluargaPenyakit: rkp,
    riwayatDiriSendiri: rds,
    perilakuBerisikoDiriSendiri: pbd,
    hasAny: rkp !== null || rds !== null || pbd !== null,
  };
}

function parseAnakRemajaProfileJson(raw: unknown): {
  riwayatKeluargaPenyakit: string[] | null;
  perilakuBerisikoDiriSendiri: string[] | null;
  hasAny: boolean;
} {
  const rec = asRecord(raw);
  if (!rec) {
    return {
      riwayatKeluargaPenyakit: null,
      perilakuBerisikoDiriSendiri: null,
      hasAny: false,
    };
  }
  const rkp = asStringArrayOrNull(rec["riwayat_keluarga_penyakit"]);
  const pbd = asStringArrayOrNull(rec["perilaku_berisiko_diri_sendiri"]);
  return {
    riwayatKeluargaPenyakit: rkp,
    perilakuBerisikoDiriSendiri: pbd,
    hasAny: rkp !== null || pbd !== null,
  };
}

function parseBayiBalitaAprasProfileJson(raw: unknown): {
  bbLahir: number | null;
  tbLahir: number | null;
  hasAny: boolean;
} {
  const rec = asRecord(raw);
  if (!rec) return { bbLahir: null, tbLahir: null, hasAny: false };
  const bbLahir = asFiniteNumberOrNull(rec["berat_badan_lahir"]);
  const tbLahir = asFiniteNumberOrNull(rec["tinggi_badan_lahir"]);
  return {
    bbLahir,
    tbLahir,
    hasAny: bbLahir !== null || tbLahir !== null,
  };
}

function parseIbuHamilProfileJson(raw: unknown): {
  data: {
    jarak_anak_sebelumnya: JarakAnakOption | null;
    hamil_anak_ke: number | null;
    bb_sebelum_hamil: number | null;
    tb_sebelum_hamil: number | null;
  } | null;
  hasAny: boolean;
} {
  const rec = asRecord(raw);
  if (!rec) return { data: null, hasAny: false };
  const jarak = asNonEmptyStringOrNull(rec["jarak_anak_sebelumnya"]) as JarakAnakOption | null;
  const hamilAnakKe = asFiniteNumberOrNull(rec["hamil_anak_ke"]);
  const bb = asFiniteNumberOrNull(rec["bb_sebelum_hamil"]);
  const tb = asFiniteNumberOrNull(rec["tb_sebelum_hamil"]);
  const hasAny = jarak !== null || hamilAnakKe !== null || bb !== null || tb !== null;
  return {
    data: hasAny
      ? {
          jarak_anak_sebelumnya: jarak,
          hamil_anak_ke: hamilAnakKe,
          bb_sebelum_hamil: bb,
          tb_sebelum_hamil: tb,
        }
      : null,
    hasAny,
  };
}

function parseIbuNifasProfileJson(raw: unknown): {
  data: IdentitasData1xPersalinanInput | null;
  hasAny: boolean;
} {
  const rec = asRecord(raw);
  if (!rec) return { data: null, hasAny: false };
  const anakKe = asFiniteNumberOrNull(rec["anak_ke"]);
  const tempatBersalin = asNonEmptyStringOrNull(rec["tempat_bersalin"]);
  const rawCara = asNonEmptyStringOrNull(rec["cara_persalinan"]);
  const caraPersalinan =
    rawCara && (CARA_PERSALINAN_OPTIONS as readonly string[]).includes(rawCara)
      ? (rawCara as CaraPersalinanOption)
      : null;
  const bb = asFiniteNumberOrNull(rec["bb_sebelum_hamil"]);
  const tb = asFiniteNumberOrNull(rec["tb_sebelum_hamil"]);
  const tglYmd = asIsoDateYmdOrNull(rec["tanggal_bersalin"]);
  const hasAny =
    anakKe !== null ||
    tempatBersalin !== null ||
    caraPersalinan !== null ||
    bb !== null ||
    tb !== null ||
    tglYmd !== null;
  return {
    data: hasAny
      ? {
          anak_ke: anakKe,
          tempat_bersalin: tempatBersalin,
          cara_persalinan: caraPersalinan,
          bb_sebelum_hamil: bb,
          tb_sebelum_hamil: tb,
          tanggal_bersalin: tglYmd ? new Date(`${tglYmd}T00:00:00.000Z`) : null,
        }
      : null,
    hasAny,
  };
}

// ─── Pembacaan Konteks dengan Prioritas Profil + Fallback DESC ───────────────

export interface ResolvedRiwayatDanDataAwal {
  bbLahir: number | null;
  tbLahir: number | null;
  riwayatKeluargaPenyakit: string[] | null;
  riwayatDiriSendiri: string[] | null;
  perilakuBerisikoDiriSendiri: string[] | null;
  data1xIbuHamil: {
    jarak_anak_sebelumnya: JarakAnakOption | null;
    hamil_anak_ke: number | null;
    bb_sebelum_hamil: number | null;
    tb_sebelum_hamil: number | null;
  } | null;
  data1xNifasMenyusui: IdentitasData1xPersalinanInput | null;
}

/**
 * Mengambil data riwayat, perilaku berisiko, dan data awal terkini per warga.
 *
 * Urutan prioritas:
 * 1. Tabel `profil_riwayat_skrining_warga` (sumber utama Opsi B).
 * 2. Fallback otomatis ke baris `hasil_skrining` TERBARU (`tanggal_kunjungan DESC, id DESC`)
 *    untuk warga lama yang belum memiliki baris/kolom terkait pada tabel profil baru.
 *
 * Membedakan dengan tegas antara belum pernah diisi (`null`) dan sudah diisi tapi kosong (`[]`).
 */
export async function resolveRiwayatDanDataAwalForWarga(params: {
  wargaId: number;
  isBayiBalitaApras: boolean;
  isAnakRemaja: boolean;
  isIbuHamil: boolean;
  isIbuNifasMenyusui: boolean;
  isDewasaLansia: boolean;
  db?: DbClient;
}): Promise<ResolvedRiwayatDanDataAwal> {
  const client = params.db ?? prisma;
  const { wargaId } = params;

  const profil = await client.profil_riwayat_skrining_warga.findUnique({
    where: { warga_id: wargaId },
    select: {
      riwayat_perilaku_k3: true,
      riwayat_perilaku_k2_anak_remaja: true,
      data_awal_bayi_balita_apras: true,
      data_awal_ibu_hamil: true,
      data_awal_ibu_nifas_menyusui: true,
    },
  });

  const profilBba = params.isBayiBalitaApras
    ? parseBayiBalitaAprasProfileJson(profil?.data_awal_bayi_balita_apras)
    : null;
  const profilAr = params.isAnakRemaja
    ? parseAnakRemajaProfileJson(profil?.riwayat_perilaku_k2_anak_remaja)
    : null;
  const profilHamil = params.isIbuHamil
    ? parseIbuHamilProfileJson(profil?.data_awal_ibu_hamil)
    : null;
  const profilNifas = params.isIbuNifasMenyusui
    ? parseIbuNifasProfileJson(profil?.data_awal_ibu_nifas_menyusui)
    : null;
  const profilK3 = params.isDewasaLansia
    ? parseK3ProfileJson(profil?.riwayat_perilaku_k3)
    : null;

  const needsFallbackBba = params.isBayiBalitaApras && !profilBba?.hasAny;
  const needsFallbackAr = params.isAnakRemaja && !profilAr?.hasAny;
  const needsFallbackHamil = params.isIbuHamil && !profilHamil?.hasAny;
  const needsFallbackNifas = params.isIbuNifasMenyusui && !profilNifas?.hasAny;
  const needsFallbackK3 = params.isDewasaLansia && !profilK3?.hasAny;

  const [fallbackBbaRows, fallbackArRows, fallbackHamilRows, fallbackNifasRows, fallbackK3Rows] =
    await Promise.all([
      needsFallbackBba
        ? client.hasil_skrining.findMany({
            where: {
              warga_id: wargaId,
              kategori_form_skrining: "Form Bayi/Balita/Apras",
            },
            orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
            select: { payload_jawaban: true },
            take: 20,
          })
        : Promise.resolve([]),
      needsFallbackAr
        ? client.hasil_skrining.findMany({
            where: {
              warga_id: wargaId,
              kategori_form_skrining: "Form Anak/Remaja",
            },
            orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
            select: { payload_jawaban: true },
            take: 20,
          })
        : Promise.resolve([]),
      needsFallbackHamil
        ? client.hasil_skrining.findMany({
            where: {
              warga_id: wargaId,
              kategori_form_skrining: "Form Ibu Hamil",
            },
            orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
            select: { payload_jawaban: true },
            take: 20,
          })
        : Promise.resolve([]),
      needsFallbackNifas
        ? client.hasil_skrining.findMany({
            where: {
              warga_id: wargaId,
              kategori_form_skrining: "Form Ibu Nifas/Menyusui",
            },
            orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
            select: { payload_jawaban: true },
            take: 20,
          })
        : Promise.resolve([]),
      needsFallbackK3
        ? client.hasil_skrining.findMany({
            where: {
              warga_id: wargaId,
              kategori_form_skrining: { in: ["Form Dewasa/Lansia", "Form AKS"] },
            },
            orderBy: [{ tanggal_kunjungan: "desc" }, { id: "desc" }],
            select: { payload_jawaban: true },
            take: 20,
          })
        : Promise.resolve([]),
    ]);

  let bbLahir: number | null = profilBba?.bbLahir ?? null;
  let tbLahir: number | null = profilBba?.tbLahir ?? null;
  if (needsFallbackBba) {
    for (const row of fallbackBbaRows) {
      const parsed = parseBayiBalitaAprasProfileJson(row.payload_jawaban);
      if (parsed.hasAny) {
        bbLahir = parsed.bbLahir;
        tbLahir = parsed.tbLahir;
        break;
      }
    }
  }

  let riwayatKeluargaPenyakit: string[] | null = null;
  let riwayatDiriSendiri: string[] | null = null;
  let perilakuBerisikoDiriSendiri: string[] | null = null;

  if (params.isAnakRemaja) {
    if (profilAr?.hasAny) {
      riwayatKeluargaPenyakit = profilAr.riwayatKeluargaPenyakit;
      perilakuBerisikoDiriSendiri = profilAr.perilakuBerisikoDiriSendiri;
    } else if (needsFallbackAr) {
      for (const row of fallbackArRows) {
        const parsed = parseAnakRemajaProfileJson(row.payload_jawaban);
        if (parsed.hasAny) {
          riwayatKeluargaPenyakit = parsed.riwayatKeluargaPenyakit;
          perilakuBerisikoDiriSendiri = parsed.perilakuBerisikoDiriSendiri;
          break;
        }
      }
    }
  }

  if (params.isDewasaLansia) {
    if (profilK3?.hasAny) {
      riwayatKeluargaPenyakit = profilK3.riwayatKeluargaPenyakit;
      riwayatDiriSendiri = profilK3.riwayatDiriSendiri;
      perilakuBerisikoDiriSendiri = profilK3.perilakuBerisikoDiriSendiri;
    } else if (needsFallbackK3) {
      for (const row of fallbackK3Rows) {
        const parsed = parseK3ProfileJson(row.payload_jawaban);
        if (parsed.hasAny) {
          riwayatKeluargaPenyakit = parsed.riwayatKeluargaPenyakit;
          riwayatDiriSendiri = parsed.riwayatDiriSendiri;
          perilakuBerisikoDiriSendiri = parsed.perilakuBerisikoDiriSendiri;
          break;
        }
      }
    }
  }

  let data1xIbuHamil: ResolvedRiwayatDanDataAwal["data1xIbuHamil"] =
    profilHamil?.data ?? null;
  if (needsFallbackHamil) {
    for (const row of fallbackHamilRows) {
      const parsed = parseIbuHamilProfileJson(row.payload_jawaban);
      if (parsed.hasAny) {
        data1xIbuHamil = parsed.data;
        break;
      }
    }
  }

  let data1xNifasMenyusui: ResolvedRiwayatDanDataAwal["data1xNifasMenyusui"] =
    profilNifas?.data ?? null;
  if (needsFallbackNifas) {
    for (const row of fallbackNifasRows) {
      const parsed = parseIbuNifasProfileJson(row.payload_jawaban);
      if (parsed.hasAny) {
        data1xNifasMenyusui = parsed.data;
        break;
      }
    }
  }

  return {
    bbLahir,
    tbLahir,
    riwayatKeluargaPenyakit,
    riwayatDiriSendiri,
    perilakuBerisikoDiriSendiri,
    data1xIbuHamil,
    data1xNifasMenyusui,
  };
}

// ─── Sinkronisasi Profil Saat Simpan Skrining Utama ──────────────────────────

function extractProfilFieldByForm(
  kategoriForm: string,
  payloadJawaban: Record<string, unknown>,
):
  | {
      column: "riwayat_perilaku_k3";
      value: K3RiwayatPerilakuData;
    }
  | {
      column: "riwayat_perilaku_k2_anak_remaja";
      value: K2AnakRemajaRiwayatPerilakuData;
    }
  | {
      column: "data_awal_bayi_balita_apras";
      value: K2BayiBalitaAprasDataAwal;
    }
  | {
      column: "data_awal_ibu_hamil";
      value: K2IbuHamilDataAwal;
    }
  | {
      column: "data_awal_ibu_nifas_menyusui";
      value: K2IbuNifasMenyusuiDataAwal;
    }
  | null {
  if (kategoriForm === "Form Dewasa/Lansia" || kategoriForm === "Form AKS") {
    const parsed = parseK3ProfileJson(payloadJawaban);
    if (!parsed.hasAny) return null;
    return {
      column: "riwayat_perilaku_k3",
      value: {
        riwayat_keluarga_penyakit: (parsed.riwayatKeluargaPenyakit ?? []) as K3RiwayatPerilakuData["riwayat_keluarga_penyakit"],
        riwayat_diri_sendiri: (parsed.riwayatDiriSendiri ?? []) as K3RiwayatPerilakuData["riwayat_diri_sendiri"],
        perilaku_berisiko_diri_sendiri: (parsed.perilakuBerisikoDiriSendiri ?? []) as K3RiwayatPerilakuData["perilaku_berisiko_diri_sendiri"],
      },
    };
  }

  if (kategoriForm === "Form Anak/Remaja") {
    const parsed = parseAnakRemajaProfileJson(payloadJawaban);
    if (!parsed.hasAny) return null;
    return {
      column: "riwayat_perilaku_k2_anak_remaja",
      value: {
        riwayat_keluarga_penyakit: (parsed.riwayatKeluargaPenyakit ?? []) as K2AnakRemajaRiwayatPerilakuData["riwayat_keluarga_penyakit"],
        perilaku_berisiko_diri_sendiri: (parsed.perilakuBerisikoDiriSendiri ?? []) as K2AnakRemajaRiwayatPerilakuData["perilaku_berisiko_diri_sendiri"],
      },
    };
  }

  if (kategoriForm === "Form Bayi/Balita/Apras") {
    const parsed = parseBayiBalitaAprasProfileJson(payloadJawaban);
    if (!parsed.hasAny) return null;
    return {
      column: "data_awal_bayi_balita_apras",
      value: {
        berat_badan_lahir: parsed.bbLahir,
        tinggi_badan_lahir: parsed.tbLahir,
      },
    };
  }

  if (kategoriForm === "Form Ibu Hamil") {
    const parsed = parseIbuHamilProfileJson(payloadJawaban);
    if (!parsed.hasAny || !parsed.data) return null;
    return {
      column: "data_awal_ibu_hamil",
      value: {
        jarak_anak_sebelumnya: parsed.data.jarak_anak_sebelumnya,
        hamil_anak_ke: parsed.data.hamil_anak_ke,
        bb_sebelum_hamil: parsed.data.bb_sebelum_hamil,
        tb_sebelum_hamil: parsed.data.tb_sebelum_hamil,
      },
    };
  }

  if (kategoriForm === "Form Ibu Nifas/Menyusui") {
    const parsed = parseIbuNifasProfileJson(payloadJawaban);
    if (!parsed.hasAny || !parsed.data) return null;
    const tglStr = parsed.data.tanggal_bersalin
      ? parsed.data.tanggal_bersalin.toISOString().slice(0, 10)
      : null;
    return {
      column: "data_awal_ibu_nifas_menyusui",
      value: {
        anak_ke: parsed.data.anak_ke ?? null,
        tempat_bersalin: parsed.data.tempat_bersalin ?? null,
        cara_persalinan: parsed.data.cara_persalinan ?? null,
        bb_sebelum_hamil: parsed.data.bb_sebelum_hamil ?? null,
        tb_sebelum_hamil: parsed.data.tb_sebelum_hamil ?? null,
        tanggal_bersalin: tglStr,
      },
    };
  }

  return null;
}

/**
 * Menyinkronkan blok riwayat/data awal dengan tabel `profil_riwayat_skrining_warga`
 * saat form skrining utama disimpan.
 *
 * - Bila kolom profil masih NULL (kunjungan ke-1 / warga lama belum terindeks):
 *   upsert nilai dari payload kunjungan ini ke tabel profil baru.
 * - Bila kolom profil sudah terisi (non-null):
 *   TIDAK menimpa profil; mengembalikan nilai snapshot terkini dari profil agar
 *   `hasil_skrining.payload_jawaban` kunjungan BARU ini merekam kondisi terkini.
 * - TIDAK pernah mengubah `hasil_skrining` kunjungan atau bulan sebelumnya.
 */
export async function sinkronisasiDanSnapshotProfilSkrining(
  tx: Prisma.TransactionClient,
  input: {
    wargaId: number;
    kategoriForm: string;
    payloadJawaban: Record<string, unknown>;
    pencatatKaderId?: number | null;
    pencatatNamaSnapshot?: string | null;
    modul: "Meja Kluster 2" | "Meja Kluster 3";
  },
): Promise<Record<string, unknown>> {
  const { wargaId, kategoriForm, payloadJawaban, pencatatKaderId, pencatatNamaSnapshot, modul } = input;

  const isTargetForm =
    kategoriForm === "Form Dewasa/Lansia" ||
    kategoriForm === "Form AKS" ||
    kategoriForm === "Form Anak/Remaja" ||
    kategoriForm === "Form Bayi/Balita/Apras" ||
    kategoriForm === "Form Ibu Hamil" ||
    kategoriForm === "Form Ibu Nifas/Menyusui";

  if (!isTargetForm) return payloadJawaban;

  const existingProfil = await tx.profil_riwayat_skrining_warga.findUnique({
    where: { warga_id: wargaId },
    select: {
      id: true,
      riwayat_perilaku_k3: true,
      riwayat_perilaku_k2_anak_remaja: true,
      data_awal_bayi_balita_apras: true,
      data_awal_ibu_hamil: true,
      data_awal_ibu_nifas_menyusui: true,
    },
  });

  // Tentukan kolom target berdasarkan form
  const targetColumn =
    kategoriForm === "Form Dewasa/Lansia" || kategoriForm === "Form AKS"
      ? "riwayat_perilaku_k3"
      : kategoriForm === "Form Anak/Remaja"
        ? "riwayat_perilaku_k2_anak_remaja"
        : kategoriForm === "Form Bayi/Balita/Apras"
          ? "data_awal_bayi_balita_apras"
          : kategoriForm === "Form Ibu Hamil"
            ? "data_awal_ibu_hamil"
            : "data_awal_ibu_nifas_menyusui";

  const existingColumnValue = existingProfil?.[targetColumn] ?? null;

  // Jika profil sudah punya nilai resmi (non-null), overlay snapshot terkini ke kunjungan BARU ini
  // tanpa mengubah profil maupun arsip kunjungan lama.
  if (existingColumnValue !== null && existingColumnValue !== undefined) {
    const rec = asRecord(existingColumnValue);
    if (!rec) return payloadJawaban;

    if (targetColumn === "riwayat_perilaku_k3") {
      return {
        ...payloadJawaban,
        riwayat_keluarga_penyakit:
          asStringArrayOrNull(rec["riwayat_keluarga_penyakit"]) ??
          payloadJawaban["riwayat_keluarga_penyakit"],
        riwayat_diri_sendiri:
          asStringArrayOrNull(rec["riwayat_diri_sendiri"]) ??
          payloadJawaban["riwayat_diri_sendiri"],
        perilaku_berisiko_diri_sendiri:
          asStringArrayOrNull(rec["perilaku_berisiko_diri_sendiri"]) ??
          payloadJawaban["perilaku_berisiko_diri_sendiri"],
      };
    }
    if (targetColumn === "riwayat_perilaku_k2_anak_remaja") {
      return {
        ...payloadJawaban,
        riwayat_keluarga_penyakit:
          asStringArrayOrNull(rec["riwayat_keluarga_penyakit"]) ??
          payloadJawaban["riwayat_keluarga_penyakit"],
        perilaku_berisiko_diri_sendiri:
          asStringArrayOrNull(rec["perilaku_berisiko_diri_sendiri"]) ??
          payloadJawaban["perilaku_berisiko_diri_sendiri"],
      };
    }
    if (targetColumn === "data_awal_bayi_balita_apras") {
      return {
        ...payloadJawaban,
        berat_badan_lahir:
          "berat_badan_lahir" in rec ? rec["berat_badan_lahir"] : payloadJawaban["berat_badan_lahir"],
        tinggi_badan_lahir:
          "tinggi_badan_lahir" in rec ? rec["tinggi_badan_lahir"] : payloadJawaban["tinggi_badan_lahir"],
      };
    }
    if (targetColumn === "data_awal_ibu_hamil") {
      return {
        ...payloadJawaban,
        jarak_anak_sebelumnya:
          "jarak_anak_sebelumnya" in rec ? rec["jarak_anak_sebelumnya"] : payloadJawaban["jarak_anak_sebelumnya"],
        hamil_anak_ke:
          "hamil_anak_ke" in rec ? rec["hamil_anak_ke"] : payloadJawaban["hamil_anak_ke"],
        bb_sebelum_hamil:
          "bb_sebelum_hamil" in rec ? rec["bb_sebelum_hamil"] : payloadJawaban["bb_sebelum_hamil"],
        tb_sebelum_hamil:
          "tb_sebelum_hamil" in rec ? rec["tb_sebelum_hamil"] : payloadJawaban["tb_sebelum_hamil"],
      };
    }
    if (targetColumn === "data_awal_ibu_nifas_menyusui") {
      return {
        ...payloadJawaban,
        anak_ke: "anak_ke" in rec ? rec["anak_ke"] : payloadJawaban["anak_ke"],
        tempat_bersalin:
          "tempat_bersalin" in rec ? rec["tempat_bersalin"] : payloadJawaban["tempat_bersalin"],
        cara_persalinan:
          "cara_persalinan" in rec ? rec["cara_persalinan"] : payloadJawaban["cara_persalinan"],
        bb_sebelum_hamil:
          "bb_sebelum_hamil" in rec ? rec["bb_sebelum_hamil"] : payloadJawaban["bb_sebelum_hamil"],
        tb_sebelum_hamil:
          "tb_sebelum_hamil" in rec ? rec["tb_sebelum_hamil"] : payloadJawaban["tb_sebelum_hamil"],
        tanggal_bersalin:
          "tanggal_bersalin" in rec ? rec["tanggal_bersalin"] : payloadJawaban["tanggal_bersalin"],
      };
    }
    return payloadJawaban;
  }

  // Belum ada nilai di kolom profil -> ekstrak dari payload kunjungan pertama dan upsert
  const extracted = extractProfilFieldByForm(kategoriForm, payloadJawaban);
  if (!extracted) return payloadJawaban;

  const auditFields = {
    pengedit_kader_id: pencatatKaderId ?? null,
    pengedit_nama_snapshot: pencatatNamaSnapshot?.trim().slice(0, 100) || null,
    pengedit_modul: modul,
  };

  if (!existingProfil) {
    await tx.profil_riwayat_skrining_warga.create({
      data: {
        warga_id: wargaId,
        [extracted.column]: extracted.value as unknown as Prisma.InputJsonValue,
        ...auditFields,
      },
    });
  } else {
    await tx.profil_riwayat_skrining_warga.update({
      where: { warga_id: wargaId },
      data: {
        [extracted.column]: extracted.value as unknown as Prisma.InputJsonValue,
        ...auditFields,
      },
    });
  }

  return payloadJawaban;
}

// ─── Narasi Audit Log ────────────────────────────────────────────────────────

function buildAuditDescription(
  blok: RiwayatDataAwalBlok,
  wargaNama: string,
  isUpdateExisting: boolean,
): string {
  switch (blok) {
    case "K3_RIWAYAT_PERILAKU":
      return isUpdateExisting
        ? `Memperbarui riwayat penyakit dan perilaku berisiko (Dewasa/Lansia & AKS) untuk warga ${wargaNama}.`
        : `Menyimpan riwayat penyakit dan perilaku berisiko (Dewasa/Lansia & AKS) untuk warga ${wargaNama}.`;
    case "K2_ANAK_REMAJA_RIWAYAT_PERILAKU":
      return isUpdateExisting
        ? `Memperbarui riwayat penyakit dan perilaku berisiko (Anak/Remaja) untuk warga ${wargaNama}.`
        : `Menyimpan riwayat penyakit dan perilaku berisiko (Anak/Remaja) untuk warga ${wargaNama}.`;
    case "K2_BAYI_BALITA_APRAS_DATA_AWAL":
      return isUpdateExisting
        ? `Mengoreksi data awal kelahiran (BB Lahir & TB Lahir) untuk warga ${wargaNama}.`
        : `Menyimpan data awal kelahiran (BB Lahir & TB Lahir) untuk warga ${wargaNama}.`;
    case "K2_IBU_HAMIL_DATA_AWAL":
      return isUpdateExisting
        ? `Mengoreksi data awal kehamilan (jarak anak, hamil anak ke, BB & TB sebelum hamil) untuk warga ${wargaNama}.`
        : `Menyimpan data awal kehamilan (jarak anak, hamil anak ke, BB & TB sebelum hamil) untuk warga ${wargaNama}.`;
    case "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL":
      return isUpdateExisting
        ? `Mengoreksi data awal persalinan (anak ke, tempat & cara persalinan, BB/TB sebelum hamil, tanggal bersalin) untuk warga ${wargaNama}.`
        : `Menyimpan data awal persalinan (anak ke, tempat & cara persalinan, BB/TB sebelum hamil, tanggal bersalin) untuk warga ${wargaNama}.`;
  }
}

// ─── Endpoint Mutasi Atomik: PATCH /api/queue/[queueId]/riwayat-data-awal ────

export async function updateRiwayatDataAwalByQueue(params: {
  queueId: string;
  payload: RiwayatDataAwalPatchInput;
  petugas: {
    kaderId: number;
    namaSnapshot: string;
  };
  modul: "Meja Kluster 2" | "Meja Kluster 3";
}): Promise<RiwayatDataAwalSavedPayload> {
  const { queueId, payload, petugas, modul } = params;

  return prisma.$transaction(
    async (tx) => {
      const queue = await tx.antrean.findUnique({
        where: { id: queueId },
        include: {
          riwayat_pendaftaran: {
            include: {
              master_warga: {
                select: {
                  id: true,
                  nama: true,
                  jenis_kelamin: true,
                  tanggal_lahir: true,
                  tanggal_meninggal: true,
                  status_medis: true,
                },
              },
            },
          },
        },
      });

      const isActiveStatus =
        queue?.status === status_antrean.DIPANGGIL ||
        queue?.status === status_antrean.SEDANG_DIPERIKSA;

      if (
        !queue ||
        queue.kategori !== payload.category ||
        queue.tanggal_operasional.getTime() !== getOperationalDate().getTime() ||
        !isActiveStatus ||
        !queue.riwayat_pendaftaran?.master_warga
      ) {
        throw new RiwayatDataAwalConflictError(PESAN_SESI_ANTREAN_TIDAK_AKTIF);
      }

      // Sumber warga & usia WAJIB dari database, bukan dari request klien
      const warga = queue.riwayat_pendaftaran.master_warga;
      const rawStatusMedis = warga.status_medis as string | null;
      const normalizedStatusMedis: "Ibu Hamil" | "Ibu Nifas" | "Ibu Menyusui" | null =
        rawStatusMedis === "IBU_HAMIL" || rawStatusMedis === "Ibu Hamil"
          ? "Ibu Hamil"
          : rawStatusMedis === "IBU_NIFAS" || rawStatusMedis === "Ibu Nifas"
            ? "Ibu Nifas"
            : rawStatusMedis === "IBU_MENYUSUI" || rawStatusMedis === "Ibu Menyusui"
              ? "Ibu Menyusui"
              : null;

      const normalizedJenisKelamin =
        warga.jenis_kelamin === "PEREMPUAN" ? "Perempuan" : "Laki-laki";

      const aturanAktif = await getAturanStatusUsiaAktif({ db: tx });
      const derived = hitungDerivedWarga(
        warga.tanggal_lahir,
        warga.tanggal_meninggal,
        normalizedStatusMedis,
        normalizedJenisKelamin,
        aturanAktif,
      );
      const forms = getFormYangDiizinkanUntukMeja(
        payload.category,
        {
          usia: derived.usia,
          jenis_kelamin: normalizedJenisKelamin,
          status_usia: hitungStatusUsia(derived.usia_bulan, derived.usia, aturanAktif),
          sasaran_individu: derived.sasaran_individu,
          status_medis: normalizedStatusMedis,
        },
        aturanAktif,
      );

      // Verifikasi kesesuaian sasaran warga dengan blok yang diminta
      let isEligible = false;
      if (payload.blok === "K3_RIWAYAT_PERILAKU") {
        isEligible =
          payload.category === "KLUSTER_3" &&
          (["Dewasa", "Lansia"].includes(derived.sasaran_individu) ||
            forms.some((f) => f.jenis_form === "Form Dewasa/Lansia" || f.jenis_form === "Form AKS"));
      } else if (payload.blok === "K2_ANAK_REMAJA_RIWAYAT_PERILAKU") {
        isEligible =
          payload.category === "KLUSTER_2" &&
          (["Anak", "Remaja"].includes(derived.sasaran_individu) ||
            forms.some((f) => f.jenis_form === "Form Anak/Remaja"));
      } else if (payload.blok === "K2_BAYI_BALITA_APRAS_DATA_AWAL") {
        isEligible =
          payload.category === "KLUSTER_2" &&
          (["Bayi", "Balita", "Apras"].includes(derived.sasaran_individu) ||
            forms.some((f) => f.jenis_form === "Form Bayi/Balita/Apras"));
      } else if (payload.blok === "K2_IBU_HAMIL_DATA_AWAL") {
        isEligible =
          payload.category === "KLUSTER_2" &&
          (derived.sasaran_individu === "Ibu Hamil" ||
            warga.status_medis === status_medis.IBU_HAMIL ||
            forms.some((f) => f.jenis_form === "Form Ibu Hamil"));
      } else if (payload.blok === "K2_IBU_NIFAS_MENYUSUI_DATA_AWAL") {
        isEligible =
          payload.category === "KLUSTER_2" &&
          (derived.sasaran_individu === "Ibu Nifas" ||
            derived.sasaran_individu === "Ibu Menyusui" ||
            warga.status_medis === status_medis.IBU_NIFAS ||
            warga.status_medis === status_medis.IBU_MENYUSUI ||
            forms.some((f) => f.jenis_form === "Form Ibu Nifas/Menyusui"));
      }

      if (!isEligible) {
        throw new RiwayatDataAwalForbiddenError(
          "Blok data yang dipilih tidak sesuai dengan sasaran warga atau meja pelayanan ini.",
        );
      }

      // Pemetaan blok ke kolom JSONB profil
      const columnByBlok: Record<
        RiwayatDataAwalBlok,
        | "riwayat_perilaku_k3"
        | "riwayat_perilaku_k2_anak_remaja"
        | "data_awal_bayi_balita_apras"
        | "data_awal_ibu_hamil"
        | "data_awal_ibu_nifas_menyusui"
      > = {
        K3_RIWAYAT_PERILAKU: "riwayat_perilaku_k3",
        K2_ANAK_REMAJA_RIWAYAT_PERILAKU: "riwayat_perilaku_k2_anak_remaja",
        K2_BAYI_BALITA_APRAS_DATA_AWAL: "data_awal_bayi_balita_apras",
        K2_IBU_HAMIL_DATA_AWAL: "data_awal_ibu_hamil",
        K2_IBU_NIFAS_MENYUSUI_DATA_AWAL: "data_awal_ibu_nifas_menyusui",
      };
      const targetColumn = columnByBlok[payload.blok];

      const existingProfil = await tx.profil_riwayat_skrining_warga.findUnique({
        where: { warga_id: warga.id },
        select: {
          riwayat_perilaku_k3: true,
          riwayat_perilaku_k2_anak_remaja: true,
          data_awal_bayi_balita_apras: true,
          data_awal_ibu_hamil: true,
          data_awal_ibu_nifas_menyusui: true,
        },
      });

      const isUpdateExisting =
        existingProfil !== null && existingProfil[targetColumn] !== null;

      const auditFields = {
        pengedit_kader_id: petugas.kaderId,
        pengedit_nama_snapshot: petugas.namaSnapshot.trim().slice(0, 100),
        pengedit_modul: modul,
      };

      const saved = await tx.profil_riwayat_skrining_warga.upsert({
        where: { warga_id: warga.id },
        create: {
          warga_id: warga.id,
          [targetColumn]: payload.data as unknown as Prisma.InputJsonValue,
          ...auditFields,
        },
        update: {
          [targetColumn]: payload.data as unknown as Prisma.InputJsonValue,
          ...auditFields,
        },
        select: {
          updated_at: true,
        },
      });

      const isKoreksi = isDataAwalHistorisBlok(payload.blok);
      await tx.log_aktivitas.create({
        data: {
          kategori_aktivitas: kategori_aktivitas.DATA_WARGA,
          jenis_ikon_status: isKoreksi
            ? jenis_ikon_status.WARNING
            : jenis_ikon_status.INFO,
          nama_aktor_snapshot: petugas.namaSnapshot.trim().slice(0, 100),
          jabatan_aktor_snapshot: modul,
          deskripsi_aktivitas: buildAuditDescription(
            payload.blok,
            warga.nama,
            isUpdateExisting,
          ),
        },
      });

      return {
        blok: payload.blok,
        updatedAt: saved.updated_at.toISOString(),
        data: payload.data,
      } as RiwayatDataAwalSavedPayload;
    },
    {
      maxWait: 15000,
      timeout: 30000,
    },
  );
}
