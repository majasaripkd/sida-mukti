import "server-only";

import prisma from "@/lib/prisma";
import {
  JENIS_FORM_SKRINING_VALUES,
  type JenisFormSkrining,
} from "@/lib/skrining";
import {
  compareRekapPetugas,
  compareRwLabels,
  compareTimestampSafe,
  formatKategoriKaderBadge,
  formatRwBadgeLabel,
  getTodayWibDateString,
  isValidDateYmd,
  normalizeNumericRwLabel,
  parseTimeOrZero,
  type RekapPetugasSortDir,
  type RekapPetugasSortField,
} from "@/lib/petugas-format";

export type RiwayatPetugasPeranFilter =
  | "SEMUA"
  | "MEJA_PENDAFTARAN"
  | "MEJA_KLUSTER_2"
  | "MEJA_KLUSTER_3"
  | "BIDAN_EDIT";

export type RiwayatPetugasJenisAksi =
  | "Pendaftaran"
  | "Pencatatan Skrining"
  | "Koreksi Skrining";

export type RiwayatPetugasJenisAksiFilter =
  | "SEMUA"
  | "PENDAFTARAN"
  | "PENCATATAN"
  | "KOREKSI";

export type RiwayatPetugasKategoriFilter = "SEMUA" | "K2" | "K3" | "BIDAN";

export type RiwayatPetugasStatusKaderFilter =
  | "SEMUA"
  | "AKTIF"
  | "NONAKTIF"
  | "TERHAPUS";

export type RiwayatPetugasStatusKeaktifan =
  | "AKTIF"
  | "NONAKTIF"
  | "TERHAPUS"
  | "BIDAN";

export type RiwayatPetugasFormFilter = "SEMUA" | JenisFormSkrining;

export interface RiwayatPetugasQueryParams {
  startDate?: string;
  endDate?: string;
  peran?: string;
  q?: string;
  jenisAksi?: string;
  kategori?: string;
  rw?: string;
  form?: string;
  statusKader?: string;
  includeBidan?: boolean | string;
  petugasKey?: string;
  sort?: string;
  dir?: string;
  limit?: number;
  offset?: number;
}

export interface RiwayatPetugasSummary {
  totalPendaftaran: number;
  totalPencatatan: number;
  totalKoreksi: number;
  totalKaderAktif: number;
  totalBidanAktif: number;
}

export interface RekapKaderItem {
  key: string;
  kaderId: number | null;
  nama: string;
  kategoriKader: string | null;
  rtRw: string | null;
  isBidan: boolean;
  statusKeaktifan: RiwayatPetugasStatusKeaktifan;
  jumlahPendaftaran: number;
  jumlahSkriningDicatat: number;
  jumlahEdit: number;
  totalAksi: number;
  terakhirBertugas: string; // ISO string
}

export interface RiwayatPetugasAktivitasItem {
  id: string;
  waktu: string; // ISO string
  tanggal: string; // YYYY-MM-DD
  meja: string;
  aksi: RiwayatPetugasJenisAksi;
  namaPetugas: string;
  kaderId: number | null;
  isBidan: boolean;
  namaWarga: string;
  kategoriForm: string | null;
}

export interface RiwayatPetugasResult {
  filters: {
    startDate: string;
    endDate: string;
    peran: RiwayatPetugasPeranFilter;
    q: string;
    jenisAksi: RiwayatPetugasJenisAksiFilter;
    kategori: RiwayatPetugasKategoriFilter;
    rw: string;
    form: RiwayatPetugasFormFilter;
    statusKader: RiwayatPetugasStatusKaderFilter;
    includeBidan: boolean;
    petugasKey: string;
    sort: RekapPetugasSortField;
    dir: RekapPetugasSortDir;
  };
  availableRw: string[];
  summary: RiwayatPetugasSummary;
  rekapPerKader: RekapKaderItem[];
  aktivitas: {
    items: RiwayatPetugasAktivitasItem[];
    total: number;
    hasMore: boolean;
    offset: number;
    limit: number;
  };
}

const VALID_PERAN: readonly RiwayatPetugasPeranFilter[] = [
  "SEMUA",
  "MEJA_PENDAFTARAN",
  "MEJA_KLUSTER_2",
  "MEJA_KLUSTER_3",
  "BIDAN_EDIT",
] as const;

const VALID_JENIS_AKSI: readonly RiwayatPetugasJenisAksiFilter[] = [
  "SEMUA",
  "PENDAFTARAN",
  "PENCATATAN",
  "KOREKSI",
] as const;

const VALID_KATEGORI: readonly RiwayatPetugasKategoriFilter[] = [
  "SEMUA",
  "K2",
  "K3",
  "BIDAN",
] as const;

const VALID_STATUS_KADER: readonly RiwayatPetugasStatusKaderFilter[] = [
  "SEMUA",
  "AKTIF",
  "NONAKTIF",
  "TERHAPUS",
] as const;

const VALID_SORT_FIELDS: readonly RekapPetugasSortField[] = [
  "terakhirBertugas",
  "totalAksi",
  "jumlahPendaftaran",
  "jumlahSkriningDicatat",
  "jumlahEdit",
  "nama",
] as const;

const VALID_FORM_MAP = new Map<string, JenisFormSkrining>(
  JENIS_FORM_SKRINING_VALUES.map((f) => [f.toLowerCase(), f]),
);

const K2_FORMS = new Set([
  "Form Bayi/Balita/Apras",
  "Form Anak/Remaja",
  "Form Ibu Hamil",
  "Form Ibu Nifas/Menyusui",
]);

const MATERNAL_SASARAN = new Set(["Ibu Hamil", "Ibu Nifas", "Ibu Menyusui"]);

function normalizePeran(raw?: string | null): RiwayatPetugasPeranFilter {
  const upper = raw?.trim().toUpperCase() ?? "SEMUA";
  return (VALID_PERAN as readonly string[]).includes(upper)
    ? (upper as RiwayatPetugasPeranFilter)
    : "SEMUA";
}

function normalizeJenisAksi(raw?: string | null): RiwayatPetugasJenisAksiFilter {
  const upper = raw?.trim().toUpperCase() ?? "SEMUA";
  return (VALID_JENIS_AKSI as readonly string[]).includes(upper)
    ? (upper as RiwayatPetugasJenisAksiFilter)
    : "SEMUA";
}

function normalizeKategori(raw?: string | null): RiwayatPetugasKategoriFilter {
  const upper = raw?.trim().toUpperCase() ?? "SEMUA";
  return (VALID_KATEGORI as readonly string[]).includes(upper)
    ? (upper as RiwayatPetugasKategoriFilter)
    : "SEMUA";
}

function normalizeStatusKader(raw?: string | null): RiwayatPetugasStatusKaderFilter {
  const upper = raw?.trim().toUpperCase() ?? "SEMUA";
  return (VALID_STATUS_KADER as readonly string[]).includes(upper)
    ? (upper as RiwayatPetugasStatusKaderFilter)
    : "SEMUA";
}

function normalizeFormFilter(raw?: string | null): RiwayatPetugasFormFilter {
  const trimmed = raw?.trim() ?? "";
  if (!trimmed || trimmed.toUpperCase() === "SEMUA") return "SEMUA";
  return VALID_FORM_MAP.get(trimmed.toLowerCase()) ?? "SEMUA";
}

function normalizeIncludeBidan(raw?: boolean | string | null): boolean {
  if (raw === false) return false;
  if (raw === true || raw === undefined || raw === null) return true;
  const lower = raw.trim().toLowerCase();
  if (lower === "false" || lower === "0") return false;
  return true;
}

function normalizeSortField(raw?: string | null): RekapPetugasSortField {
  const trimmed = raw?.trim() ?? "";
  return (VALID_SORT_FIELDS as readonly string[]).includes(trimmed)
    ? (trimmed as RekapPetugasSortField)
    : "terakhirBertugas";
}

function normalizeSortDir(
  raw: string | null | undefined,
  sortField: RekapPetugasSortField,
): RekapPetugasSortDir {
  const lower = raw?.trim().toLowerCase() ?? "";
  if (lower === "asc" || lower === "desc") return lower;
  return sortField === "nama" ? "asc" : "desc";
}

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function normalizePetugasKey(raw?: string | null): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 180) return "";

  const kaderMatch = /^kader:(\d+)$/i.exec(trimmed);
  if (kaderMatch?.[1]) {
    const id = Number.parseInt(kaderMatch[1], 10);
    if (Number.isSafeInteger(id) && id > 0) {
      return `kader:${id}`;
    }
    return "";
  }

  const snapMatch = /^kader-snap:(.+)$/i.exec(trimmed);
  if (snapMatch?.[1]) {
    const normalized = normalizeNameKey(snapMatch[1]).slice(0, 150);
    return normalized ? `kader-snap:${normalized}` : "";
  }

  const bidanMatch = /^bidan:(.+)$/i.exec(trimmed);
  if (bidanMatch?.[1]) {
    const normalized = normalizeNameKey(bidanMatch[1]).slice(0, 150);
    return normalized ? `bidan:${normalized}` : "";
  }

  return "";
}

function buildPetugasKey(ev: {
  isBidan: boolean;
  kaderId: number | null;
  namaPetugas: string;
}): string {
  if (ev.isBidan) return `bidan:${normalizeNameKey(ev.namaPetugas)}`;
  if (ev.kaderId !== null) return `kader:${ev.kaderId}`;
  return `kader-snap:${normalizeNameKey(ev.namaPetugas)}`;
}

function getDefaultMonthRangeWib(): { startDate: string; endDate: string } {
  const today = getTodayWibDateString();
  const [year, month] = today.split("-");
  return {
    startDate: `${year}-${month}-01`,
    endDate: today,
  };
}

function resolveScreeningDesk(
  kategoriForm: string,
  nomorAntrean: string | null | undefined,
  sasaranSaatDaftar: string | null | undefined,
): "Meja Kluster 2" | "Meja Kluster 3" {
  if (K2_FORMS.has(kategoriForm)) {
    return "Meja Kluster 2";
  }
  if (kategoriForm === "Form Kesehatan Jiwa") {
    const nomor = nomorAntrean?.trim().toUpperCase() ?? "";
    if (nomor.startsWith("A")) return "Meja Kluster 2";
    if (nomor.startsWith("B")) return "Meja Kluster 3";
    if (sasaranSaatDaftar && MATERNAL_SASARAN.has(sasaranSaatDaftar)) {
      return "Meja Kluster 2";
    }
  }
  return "Meja Kluster 3";
}

/**
 * Mengambil rekap per kader dan daftar rincian aktivitas petugas lintas meja
 * (Meja Pendaftaran, Meja Kluster 2, Meja Kluster 3, dan koreksi Bidan).
 */
export async function getRiwayatPetugas(
  params: RiwayatPetugasQueryParams = {},
): Promise<RiwayatPetugasResult> {
  const defaults = getDefaultMonthRangeWib();
  let startDate = isValidDateYmd(params.startDate)
    ? params.startDate
    : defaults.startDate;
  let endDate = isValidDateYmd(params.endDate)
    ? params.endDate
    : defaults.endDate;

  if (startDate > endDate) {
    const tmp = startDate;
    startDate = endDate;
    endDate = tmp;
  }

  const peran = normalizePeran(params.peran);
  const jenisAksi = normalizeJenisAksi(params.jenisAksi);
  const kategori = normalizeKategori(params.kategori);
  const form = normalizeFormFilter(params.form);
  const statusKader = normalizeStatusKader(params.statusKader);
  const includeBidan = normalizeIncludeBidan(params.includeBidan);
  const petugasKey = normalizePetugasKey(params.petugasKey);
  const sort = normalizeSortField(params.sort);
  const dir = normalizeSortDir(params.dir, sort);
  const q = (params.q?.trim() ?? "").slice(0, 150);
  const qLower = q.toLowerCase();

  const rawLimit =
    typeof params.limit === "number" && Number.isFinite(params.limit)
      ? params.limit
      : 20;
  const rawOffset =
    typeof params.offset === "number" && Number.isFinite(params.offset)
      ? params.offset
      : 0;
  const limit = Math.min(100, Math.max(1, Math.floor(rawLimit)));
  const offset = Math.max(0, Math.floor(rawOffset));

  const dateStartUtc = new Date(`${startDate}T00:00:00.000Z`);
  const dateEndUtc = new Date(`${endDate}T00:00:00.000Z`);
  const wibStartTs = new Date(`${startDate}T00:00:00+07:00`);
  const wibEndTs = new Date(`${endDate}T23:59:59.999+07:00`);

  const fetchPendaftaran =
    (peran === "SEMUA" || peran === "MEJA_PENDAFTARAN") &&
    (jenisAksi === "SEMUA" || jenisAksi === "PENDAFTARAN") &&
    form === "SEMUA" &&
    kategori !== "BIDAN";
  const fetchPencatatan =
    (peran === "SEMUA" ||
      peran === "MEJA_KLUSTER_2" ||
      peran === "MEJA_KLUSTER_3") &&
    (jenisAksi === "SEMUA" || jenisAksi === "PENCATATAN") &&
    kategori !== "BIDAN";
  const fetchKoreksi =
    (peran === "SEMUA" ||
      peran === "MEJA_KLUSTER_2" ||
      peran === "MEJA_KLUSTER_3" ||
      peran === "BIDAN_EDIT") &&
    (jenisAksi === "SEMUA" || jenisAksi === "KOREKSI");

  const [pendaftaranRows, pencatatanRows, koreksiRows, allKaderRwRows] =
    await Promise.all([
      fetchPendaftaran
        ? prisma.riwayat_pendaftaran.findMany({
            where: {
              tanggal_pendaftaran: { gte: dateStartUtc, lte: dateEndUtc },
              petugas_nama_snapshot: { not: null },
            },
            select: {
              id: true,
              tanggal_pendaftaran: true,
              waktu_daftar: true,
              petugas_kader_id: true,
              petugas_nama_snapshot: true,
              master_warga: { select: { nama: true } },
            },
            orderBy: [{ waktu_daftar: "desc" }, { id: "desc" }],
          })
        : Promise.resolve([]),

      fetchPencatatan
        ? prisma.hasil_skrining.findMany({
            where: {
              tanggal_kunjungan: { gte: dateStartUtc, lte: dateEndUtc },
              pencatat_nama_snapshot: { not: null },
              ...(form !== "SEMUA" ? { kategori_form_skrining: form } : {}),
            },
            select: {
              id: true,
              tanggal_kunjungan: true,
              created_at: true,
              kategori_form_skrining: true,
              pencatat_kader_id: true,
              pencatat_nama_snapshot: true,
              master_warga: { select: { nama: true } },
              riwayat_pendaftaran: {
                select: {
                  nomor_antrean: true,
                  sasaran_saat_daftar: true,
                },
              },
            },
            orderBy: [{ created_at: "desc" }, { id: "desc" }],
          })
        : Promise.resolve([]),

      fetchKoreksi
        ? prisma.hasil_skrining.findMany({
            where: {
              diperbarui_pada: { gte: wibStartTs, lte: wibEndTs },
              pengedit_nama_snapshot: { not: null },
              ...(form !== "SEMUA" ? { kategori_form_skrining: form } : {}),
            },
            select: {
              id: true,
              tanggal_kunjungan: true,
              diperbarui_pada: true,
              kategori_form_skrining: true,
              pengedit_kader_id: true,
              pengedit_nama_snapshot: true,
              pengedit_modul: true,
              master_warga: { select: { nama: true } },
            },
            orderBy: [{ diperbarui_pada: "desc" }, { id: "desc" }],
          })
        : Promise.resolve([]),

      prisma.kader.findMany({
        select: { rt_rw: true },
      }),
    ]);

  // Normalisasi daftar RW unik dari data kader (diurutkan numerik)
  const rwSet = new Set<string>();
  const rwLowerMap = new Map<string, string>();
  for (const row of allKaderRwRows) {
    const label = formatRwBadgeLabel(row.rt_rw);
    if (label && label !== "-") {
      rwSet.add(label);
      rwLowerMap.set(label.toLowerCase(), label);
    }
  }

  // Validasi allowlist ketat untuk parameter RW
  const rawRw = params.rw?.trim() ?? "";
  let rw = "SEMUA";
  if (rawRw && rawRw.toUpperCase() !== "SEMUA") {
    const numericRw = normalizeNumericRwLabel(rawRw);
    if (numericRw) {
      rw = numericRw;
      rwSet.add(numericRw);
    } else {
      const matched = rwLowerMap.get(rawRw.toLowerCase());
      if (matched) {
        rw = matched;
      }
    }
  }
  const availableRw = Array.from(rwSet).sort(compareRwLabels);

  const candidateEvents: RiwayatPetugasAktivitasItem[] = [];

  for (const row of pendaftaranRows) {
    const namaPetugas = row.petugas_nama_snapshot?.trim();
    if (!namaPetugas) continue;
    const namaWarga = row.master_warga?.nama ?? "-";

    candidateEvents.push({
      id: `reg-${row.id}`,
      waktu: row.waktu_daftar.toISOString(),
      tanggal: row.tanggal_pendaftaran.toISOString().slice(0, 10),
      meja: "Meja Pendaftaran",
      aksi: "Pendaftaran",
      namaPetugas,
      kaderId: row.petugas_kader_id,
      isBidan: false,
      namaWarga,
      kategoriForm: null,
    });
  }

  for (const row of pencatatanRows) {
    const namaPetugas = row.pencatat_nama_snapshot?.trim();
    if (!namaPetugas) continue;
    const meja = resolveScreeningDesk(
      row.kategori_form_skrining,
      row.riwayat_pendaftaran?.nomor_antrean,
      row.riwayat_pendaftaran?.sasaran_saat_daftar,
    );

    if (peran === "MEJA_KLUSTER_2" && meja !== "Meja Kluster 2") continue;
    if (peran === "MEJA_KLUSTER_3" && meja !== "Meja Kluster 3") continue;

    const namaWarga = row.master_warga?.nama ?? "-";

    candidateEvents.push({
      id: `scr-${row.id}`,
      waktu: row.created_at.toISOString(),
      tanggal: row.tanggal_kunjungan.toISOString().slice(0, 10),
      meja,
      aksi: "Pencatatan Skrining",
      namaPetugas,
      kaderId: row.pencatat_kader_id,
      isBidan: false,
      namaWarga,
      kategoriForm: row.kategori_form_skrining,
    });
  }

  for (const row of koreksiRows) {
    const namaPetugas = row.pengedit_nama_snapshot?.trim();
    const waktuEdit = row.diperbarui_pada;
    if (!namaPetugas || !waktuEdit) continue;

    const modul = row.pengedit_modul?.trim() || "Tidak Diketahui";
    const isBidan = modul === "Bidan" && row.pengedit_kader_id === null;

    if (!includeBidan && isBidan) continue;
    if (peran === "MEJA_KLUSTER_2" && modul !== "Meja Kluster 2") continue;
    if (peran === "MEJA_KLUSTER_3" && modul !== "Meja Kluster 3") continue;
    if (peran === "BIDAN_EDIT" && !isBidan) continue;

    const namaWarga = row.master_warga?.nama ?? "-";

    candidateEvents.push({
      id: `edt-${row.id}`,
      waktu: waktuEdit.toISOString(),
      tanggal: getTodayWibDateString(waktuEdit),
      meja: modul,
      aksi: "Koreksi Skrining",
      namaPetugas,
      kaderId: row.pengedit_kader_id,
      isBidan,
      namaWarga,
      kategoriForm: row.kategori_form_skrining,
    });
  }

  // Ambil metadata kategori, RT/RW, nama terbaru, & status keaktifan kader
  const kaderIds = Array.from(
    new Set(
      candidateEvents
        .map((e) => e.kaderId)
        .filter((id): id is number => typeof id === "number" && id > 0),
    ),
  );

  const kaderLookup =
    kaderIds.length > 0
      ? await prisma.kader.findMany({
          where: { id: { in: kaderIds } },
          select: {
            id: true,
            nama_kader: true,
            kategori_kader: true,
            rt_rw: true,
            status_keaktifan_kader: true,
          },
        })
      : [];

  const kaderMap = new Map(kaderLookup.map((k) => [k.id, k]));

  // Terapkan filter pencarian (q), kategori, RW, dan status kader
  const rawEvents: RiwayatPetugasAktivitasItem[] = [];

  for (const ev of candidateEvents) {
    const metaKader = ev.kaderId !== null ? kaderMap.get(ev.kaderId) : undefined;
    const rawKategoriKader = metaKader?.kategori_kader?.trim() || null;
    const statusKeaktifan: RiwayatPetugasStatusKeaktifan = ev.isBidan
      ? "BIDAN"
      : metaKader
        ? metaKader.status_keaktifan_kader === "NONAKTIF"
          ? "NONAKTIF"
          : "AKTIF"
        : "TERHAPUS";

    if (qLower) {
      const matchSnapshot = ev.namaPetugas.toLowerCase().includes(qLower);
      const matchCurrentName =
        metaKader?.nama_kader?.toLowerCase().includes(qLower) ?? false;
      const matchWarga = ev.namaWarga.toLowerCase().includes(qLower);
      if (!matchSnapshot && !matchCurrentName && !matchWarga) {
        continue;
      }
    }

    if (kategori !== "SEMUA") {
      if (kategori === "BIDAN") {
        if (!ev.isBidan) continue;
      } else {
        // Kader tanpa kategori (null / terhapus) tidak boleh dianggap K2
        if (ev.isBidan || !rawKategoriKader) continue;
        const badge = formatKategoriKaderBadge(rawKategoriKader);
        if (badge !== kategori) continue;
      }
    }

    if (rw !== "SEMUA") {
      if (ev.isBidan || !metaKader?.rt_rw) continue;
      if (formatRwBadgeLabel(metaKader.rt_rw) !== rw) continue;
    }

    if (statusKader !== "SEMUA" && statusKeaktifan !== statusKader) {
      continue;
    }

    rawEvents.push(ev);
  }

  // Urutkan terbaru -> terlama dengan tie-breaker id deterministik
  rawEvents.sort((a, b) => {
    const timeDiff = compareTimestampSafe(a.waktu, b.waktu, "desc");
    if (timeDiff !== 0) return timeDiff;
    return b.id.localeCompare(a.id);
  });

  // Hitung ringkasan & agregasi per petugas (TIDAK dipengaruhi oleh petugasKey)
  let totalPendaftaran = 0;
  let totalPencatatan = 0;
  let totalKoreksi = 0;
  const distinctKaderKeys = new Set<string>();
  const distinctBidanKeys = new Set<string>();
  const rekapMap = new Map<string, RekapKaderItem>();

  for (const ev of rawEvents) {
    if (ev.aksi === "Pendaftaran") totalPendaftaran += 1;
    else if (ev.aksi === "Pencatatan Skrining") totalPencatatan += 1;
    else totalKoreksi += 1;

    const key = buildPetugasKey(ev);

    if (ev.isBidan) {
      distinctBidanKeys.add(key);
    } else {
      distinctKaderKeys.add(key);
    }

    const existing = rekapMap.get(key);
    const metaKader = ev.kaderId !== null ? kaderMap.get(ev.kaderId) : undefined;
    const rawKategoriKader = metaKader?.kategori_kader?.trim() || null;
    const statusKeaktifan: RiwayatPetugasStatusKeaktifan = ev.isBidan
      ? "BIDAN"
      : metaKader
        ? metaKader.status_keaktifan_kader === "NONAKTIF"
          ? "NONAKTIF"
          : "AKTIF"
        : "TERHAPUS";

    if (!existing) {
      rekapMap.set(key, {
        key,
        kaderId: ev.kaderId,
        nama: metaKader?.nama_kader ?? ev.namaPetugas,
        kategoriKader: ev.isBidan ? "Bidan" : rawKategoriKader,
        rtRw: ev.isBidan ? null : (metaKader?.rt_rw ?? null),
        isBidan: ev.isBidan,
        statusKeaktifan,
        jumlahPendaftaran: ev.aksi === "Pendaftaran" ? 1 : 0,
        jumlahSkriningDicatat: ev.aksi === "Pencatatan Skrining" ? 1 : 0,
        jumlahEdit: ev.aksi === "Koreksi Skrining" ? 1 : 0,
        totalAksi: 1,
        terakhirBertugas: ev.waktu,
      });
    } else {
      if (ev.aksi === "Pendaftaran") existing.jumlahPendaftaran += 1;
      else if (ev.aksi === "Pencatatan Skrining")
        existing.jumlahSkriningDicatat += 1;
      else existing.jumlahEdit += 1;
      existing.totalAksi += 1;
      if (parseTimeOrZero(ev.waktu) > parseTimeOrZero(existing.terakhirBertugas)) {
        existing.terakhirBertugas = ev.waktu;
      }
    }
  }

  const rekapPerKader = Array.from(rekapMap.values()).sort((a, b) =>
    compareRekapPetugas(a, b, sort, dir),
  );

  // Filter petugasKey HANYA menyaring rincian aktivitas
  const aktivitasEvents = petugasKey
    ? rawEvents.filter((ev) => buildPetugasKey(ev) === petugasKey)
    : rawEvents;

  const totalAktivitas = aktivitasEvents.length;
  const pagedItems = aktivitasEvents.slice(offset, offset + limit);

  return {
    filters: {
      startDate,
      endDate,
      peran,
      q,
      jenisAksi,
      kategori,
      rw,
      form,
      statusKader,
      includeBidan,
      petugasKey,
      sort,
      dir,
    },
    availableRw,
    summary: {
      totalPendaftaran,
      totalPencatatan,
      totalKoreksi,
      totalKaderAktif: distinctKaderKeys.size,
      totalBidanAktif: distinctBidanKeys.size,
    },
    rekapPerKader,
    aktivitas: {
      items: pagedItems,
      total: totalAktivitas,
      hasMore: offset + pagedItems.length < totalAktivitas,
      offset,
      limit,
    },
  };
}
