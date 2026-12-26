import "server-only";

import prisma from "@/lib/prisma";
import {
  getTodayWibDateString,
  isValidDateYmd,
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

export interface RiwayatPetugasQueryParams {
  startDate?: string;
  endDate?: string;
  peran?: string;
  q?: string;
  limit?: number;
  offset?: number;
}

export interface RiwayatPetugasSummary {
  totalPendaftaran: number;
  totalPencatatan: number;
  totalKoreksi: number;
  totalKaderAktif: number;
}

export interface RekapKaderItem {
  key: string;
  kaderId: number | null;
  nama: string;
  kategoriKader: string | null;
  rtRw: string | null;
  isBidan: boolean;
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
  };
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

function normalizeNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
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
  const q = params.q?.trim() ?? "";
  const qLower = q.toLowerCase();

  const limit = Math.min(100, Math.max(1, Math.floor(params.limit ?? 20)));
  const offset = Math.max(0, Math.floor(params.offset ?? 0));

  const dateStartUtc = new Date(`${startDate}T00:00:00.000Z`);
  const dateEndUtc = new Date(`${endDate}T00:00:00.000Z`);
  const wibStartTs = new Date(`${startDate}T00:00:00+07:00`);
  const wibEndTs = new Date(`${endDate}T23:59:59.999+07:00`);

  const fetchPendaftaran =
    peran === "SEMUA" || peran === "MEJA_PENDAFTARAN";
  const fetchPencatatan =
    peran === "SEMUA" ||
    peran === "MEJA_KLUSTER_2" ||
    peran === "MEJA_KLUSTER_3";
  const fetchKoreksi =
    peran === "SEMUA" ||
    peran === "MEJA_KLUSTER_2" ||
    peran === "MEJA_KLUSTER_3" ||
    peran === "BIDAN_EDIT";

  const [pendaftaranRows, pencatatanRows, koreksiRows] = await Promise.all([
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
  ]);

  const rawEvents: RiwayatPetugasAktivitasItem[] = [];

  for (const row of pendaftaranRows) {
    const namaPetugas = row.petugas_nama_snapshot?.trim();
    if (!namaPetugas) continue;
    const namaWarga = row.master_warga?.nama ?? "-";

    if (
      qLower &&
      !namaPetugas.toLowerCase().includes(qLower) &&
      !namaWarga.toLowerCase().includes(qLower)
    ) {
      continue;
    }

    rawEvents.push({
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
    if (
      qLower &&
      !namaPetugas.toLowerCase().includes(qLower) &&
      !namaWarga.toLowerCase().includes(qLower)
    ) {
      continue;
    }

    rawEvents.push({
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

    const modul = row.pengedit_modul?.trim() || "Meja Kluster 2";
    const isBidan = modul === "Bidan" && row.pengedit_kader_id === null;

    if (peran === "MEJA_KLUSTER_2" && modul !== "Meja Kluster 2") continue;
    if (peran === "MEJA_KLUSTER_3" && modul !== "Meja Kluster 3") continue;
    if (peran === "BIDAN_EDIT" && !isBidan) continue;

    const namaWarga = row.master_warga?.nama ?? "-";
    if (
      qLower &&
      !namaPetugas.toLowerCase().includes(qLower) &&
      !namaWarga.toLowerCase().includes(qLower)
    ) {
      continue;
    }

    rawEvents.push({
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

  // Urutkan terbaru -> terlama
  rawEvents.sort((a, b) => Date.parse(b.waktu) - Date.parse(a.waktu));

  // Ambil metadata kategori & RT/RW kader aktif/tersimpan
  const kaderIds = Array.from(
    new Set(
      rawEvents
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
          },
        })
      : [];

  const kaderMap = new Map(kaderLookup.map((k) => [k.id, k]));

  // Hitung ringkasan & agregasi per petugas
  let totalPendaftaran = 0;
  let totalPencatatan = 0;
  let totalKoreksi = 0;
  const distinctKaderKeys = new Set<string>();
  const rekapMap = new Map<string, RekapKaderItem>();

  for (const ev of rawEvents) {
    if (ev.aksi === "Pendaftaran") totalPendaftaran += 1;
    else if (ev.aksi === "Pencatatan Skrining") totalPencatatan += 1;
    else totalKoreksi += 1;

    const key = ev.isBidan
      ? `bidan:${normalizeNameKey(ev.namaPetugas)}`
      : ev.kaderId !== null
        ? `kader:${ev.kaderId}`
        : `kader-snap:${normalizeNameKey(ev.namaPetugas)}`;

    if (!ev.isBidan) {
      distinctKaderKeys.add(key);
    }

    const existing = rekapMap.get(key);
    const metaKader = ev.kaderId !== null ? kaderMap.get(ev.kaderId) : undefined;

    if (!existing) {
      rekapMap.set(key, {
        key,
        kaderId: ev.kaderId,
        nama: metaKader?.nama_kader ?? ev.namaPetugas,
        kategoriKader: ev.isBidan ? "Bidan" : (metaKader?.kategori_kader ?? null),
        rtRw: ev.isBidan ? null : (metaKader?.rt_rw ?? null),
        isBidan: ev.isBidan,
        jumlahPendaftaran: ev.aksi === "Pendaftaran" ? 1 : 0,
        jumlahSkriningDicatat: ev.aksi === "Pencatatan Skrining" ? 1 : 0,
        jumlahEdit: ev.aksi === "Koreksi Skrining" ? 1 : 0,
        totalAksi: 1,
        terakhirBertugas: ev.waktu,
      });
    } else {
      if (ev.aksi === "Pendaftaran") existing.jumlahPendaftaran += 1;
      else if (ev.aksi === "Pencatatan Skrining") existing.jumlahSkriningDicatat += 1;
      else existing.jumlahEdit += 1;
      existing.totalAksi += 1;
      if (Date.parse(ev.waktu) > Date.parse(existing.terakhirBertugas)) {
        existing.terakhirBertugas = ev.waktu;
      }
    }
  }

  const rekapPerKader = Array.from(rekapMap.values()).sort((a, b) => {
    if (b.totalAksi !== a.totalAksi) return b.totalAksi - a.totalAksi;
    return Date.parse(b.terakhirBertugas) - Date.parse(a.terakhirBertugas);
  });

  const totalAktivitas = rawEvents.length;
  const pagedItems = rawEvents.slice(offset, offset + limit);

  return {
    filters: { startDate, endDate, peran, q },
    summary: {
      totalPendaftaran,
      totalPencatatan,
      totalKoreksi,
      totalKaderAktif: distinctKaderKeys.size,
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
