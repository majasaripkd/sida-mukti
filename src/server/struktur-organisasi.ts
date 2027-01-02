/**
 * Business Logic Layer — Struktur Organisasi (PKD & FKD)
 * revisi.md Bagian C, D, E.
 * server-only: dilarang diimpor pada Client Components.
 */

import "server-only";

import path from "node:path";
import prisma from "@/lib/prisma";
import { saveUploadedFile } from "@/lib/storage";
import { deleteUploadedFile } from "@/server/upload-cleanup";
import {
  MAX_FOTO_STRUKTUR_SIZE,
  ALLOWED_FOTO_STRUKTUR_EXTENSIONS,
  type AnggotaStrukturInput,
  type KategoriOrganisasi,
} from "@/lib/validations/struktur-organisasi";

export interface StrukturOrganisasiItem {
  id: number;
  kategori_organisasi: "PKD" | "FKD";
  kelompok_pokja: string;
  nama_anggota: string;
  jabatan: string;
  is_bidan: boolean;
  urutan_tampil: number;
  foto_profil: string | null;
  nik: string | null;
  no_hp: string | null;
  created_at: Date;
  updated_at: Date | null;
}

export interface KelompokOrganisasiGroup {
  kelompok_pokja: string;
  urutan_kelompok: number;
  anggota: StrukturOrganisasiItem[];
}

function mapRowToStrukturItem(r: {
  id: number;
  kategori_organisasi: string;
  kelompok_pokja: string;
  nama_anggota: string;
  jabatan: string;
  is_bidan: boolean;
  urutan_tampil: number;
  foto_profil: string | null;
  nik: string | null;
  no_hp: string | null;
  created_at: Date;
  updated_at: Date | null;
}): StrukturOrganisasiItem {
  return {
    id: r.id,
    kategori_organisasi: r.kategori_organisasi as "PKD" | "FKD",
    kelompok_pokja: r.kelompok_pokja,
    nama_anggota: r.nama_anggota,
    jabatan: r.jabatan,
    is_bidan: r.is_bidan,
    urutan_tampil: r.urutan_tampil,
    foto_profil: r.foto_profil,
    nik: r.nik,
    no_hp: r.no_hp,
    created_at: r.created_at,
    updated_at: r.updated_at,
  };
}

function buildGroupedStruktur(
  orderedGroupNames: string[],
  items: StrukturOrganisasiItem[],
): KelompokOrganisasiGroup[] {
  const groupMap = new Map<string, StrukturOrganisasiItem[]>();

  for (const rawName of orderedGroupNames) {
    const namaKelompok = rawName.trim();
    if (namaKelompok && !groupMap.has(namaKelompok)) {
      groupMap.set(namaKelompok, []);
    }
  }

  // Fallback untuk data kelompok_pokja lama di struktur_organisasi yang belum tercatat di tabel pendamping
  for (const item of items) {
    const namaKelompok = item.kelompok_pokja.trim();
    if (!groupMap.has(namaKelompok)) {
      groupMap.set(namaKelompok, []);
    }
    groupMap.get(namaKelompok)!.push(item);
  }

  const groups: KelompokOrganisasiGroup[] = [];
  let index = 1;
  for (const [kelompok_pokja, anggota] of groupMap.entries()) {
    anggota.sort((a, b) => a.urutan_tampil - b.urutan_tampil || a.id - b.id);
    groups.push({
      kelompok_pokja,
      urutan_kelompok: index++,
      anggota,
    });
  }

  return groups;
}

// ─── Foto Profil Upload Handler ───────────────────────────────────────────────

export async function saveUploadedFotoStruktur(
  buffer: Buffer,
  originalFilename: string,
): Promise<string> {
  if (buffer.length > MAX_FOTO_STRUKTUR_SIZE) {
    throw new Error("Batas max file foto profil 1 MB.");
  }

  const ext = path.extname(originalFilename).toLowerCase();
  if (
    !ALLOWED_FOTO_STRUKTUR_EXTENSIONS.includes(
      ext as (typeof ALLOWED_FOTO_STRUKTUR_EXTENSIONS)[number],
    )
  ) {
    throw new Error("Format foto profil hanya boleh .jpg atau .png.");
  }

  return saveUploadedFile({
    buffer,
    originalFilename,
    folder: "struktur",
    prefix: "struktur",
  });
}

// ─── Bidan Dynamic Overlay Helper ─────────────────────────────────────────────

async function overlayBidanProfile(
  items: StrukturOrganisasiItem[],
): Promise<StrukturOrganisasiItem[]> {
  const hasBidan = items.some((item) => item.is_bidan);
  if (!hasBidan) return items;

  try {
    const bidan = await prisma.bidan.findFirst({
      orderBy: { id: "asc" },
      select: {
        nama_bidan: true,
        foto_profil: true,
        no_hp: true,
        nik: true,
      },
    });

    if (!bidan) return items;

    return items.map((item) => {
      if (item.is_bidan) {
        return {
          ...item,
          nama_anggota: bidan.nama_bidan,
          foto_profil: bidan.foto_profil ?? item.foto_profil,
          no_hp: bidan.no_hp || item.no_hp,
          nik: bidan.nik || item.nik,
        };
      }
      return item;
    });
  } catch (error) {
    console.error("Gagal overlay profil bidan:", error);
    return items;
  }
}

// ─── Initial Seed Provisioning (revisi.md §2) ──────────────────────────────────

let ensureInitialPromise: Promise<void> | null = null;

export async function ensureInitialStrukturData(): Promise<void> {
  if (ensureInitialPromise) {
    return ensureInitialPromise;
  }

  ensureInitialPromise = (async () => {
    try {
      const [memberCount, groupCount] = await Promise.all([
        prisma.struktur_organisasi.count(),
        prisma.struktur_organisasi_kelompok.count(),
      ]);
      if (memberCount > 0 || groupCount > 0) return;

      const bidan = await prisma.bidan.findFirst({
        orderBy: { id: "asc" },
      });

      const bidanNama = bidan?.nama_bidan || "Bidan Desa Majasari";
      const bidanFoto = bidan?.foto_profil || null;

      // Initial PKD (±9 orang)
      const pkdInitial = [
        // Pengurus Inti
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Pengurus Inti",
          nama_anggota: bidanNama,
          jabatan: "Penanggung Jawab",
          is_bidan: true,
          urutan_tampil: 1,
          foto_profil: bidanFoto,
        },
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Pengurus Inti",
          nama_anggota: "Siti Rahmawati",
          jabatan: "Ketua",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Pengurus Inti",
          nama_anggota: "Dewi Lestari",
          jabatan: "Sekretaris",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Pengurus Inti",
          nama_anggota: "Rina Kusuma",
          jabatan: "Bendahara",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        // Seksi Kesehatan (5 orang)
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Seksi Kesehatan",
          nama_anggota: "Ani Suryani",
          jabatan: "Seksi Pelayanan KIA",
          is_bidan: false,
          urutan_tampil: 1,
          foto_profil: null,
        },
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Seksi Kesehatan",
          nama_anggota: "Nur Hidayah",
          jabatan: "Seksi Imunisasi",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Seksi Kesehatan",
          nama_anggota: "Sri Wahyuni",
          jabatan: "Seksi Gizi & Pencegahan Stunting",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Seksi Kesehatan",
          nama_anggota: "Endang Supriati",
          jabatan: "Seksi Usia Produktif & Lansia",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        {
          kategori_organisasi: "PKD",
          kelompok_pokja: "Seksi Kesehatan",
          nama_anggota: "Tri Utami",
          jabatan: "Seksi Surveilans Lingkungan",
          is_bidan: false,
          urutan_tampil: 5,
          foto_profil: null,
        },
      ];

      // Initial FKD (±29 orang)
      const fkdInitial = [
        // Pimpinan Inti
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pimpinan Inti",
          nama_anggota: "H. Ahmad Fauzi",
          jabatan: "Ketua FKD",
          is_bidan: false,
          urutan_tampil: 1,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pimpinan Inti",
          nama_anggota: "Drs. Bambang Sudiro",
          jabatan: "Wakil Ketua",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pimpinan Inti",
          nama_anggota: "Eka Prasetya",
          jabatan: "Sekretaris",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pimpinan Inti",
          nama_anggota: "Hj. Ratna Juwita",
          jabatan: "Bendahara",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        // Pokja I - Pemberdayaan Masyarakat
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja I - Pemberdayaan Masyarakat",
          nama_anggota: "Sumardi",
          jabatan: "Koordinator Pokja I",
          is_bidan: false,
          urutan_tampil: 1,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja I - Pemberdayaan Masyarakat",
          nama_anggota: "Wawan Hermawan",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja I - Pemberdayaan Masyarakat",
          nama_anggota: "Suparman",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja I - Pemberdayaan Masyarakat",
          nama_anggota: "Haryanto",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja I - Pemberdayaan Masyarakat",
          nama_anggota: "Sujono",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 5,
          foto_profil: null,
        },
        // Pokja II - Upaya Kesehatan
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja II - Upaya Kesehatan",
          nama_anggota: "Dr. Hendra Gunawan",
          jabatan: "Koordinator Pokja II",
          is_bidan: false,
          urutan_tampil: 1,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja II - Upaya Kesehatan",
          nama_anggota: "Kusnadi",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja II - Upaya Kesehatan",
          nama_anggota: "Mulyadi",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja II - Upaya Kesehatan",
          nama_anggota: "Hartono",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja II - Upaya Kesehatan",
          nama_anggota: "Joko Susilo",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 5,
          foto_profil: null,
        },
        // Pokja III - Surveilans & Kesiapsiagaan
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja III - Surveilans & Kesiapsiagaan",
          nama_anggota: "Agus Supriyadi",
          jabatan: "Koordinator Pokja III",
          is_bidan: false,
          urutan_tampil: 1,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja III - Surveilans & Kesiapsiagaan",
          nama_anggota: "Rudi Hartono",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja III - Surveilans & Kesiapsiagaan",
          nama_anggota: "Dedi Setiawan",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja III - Surveilans & Kesiapsiagaan",
          nama_anggota: "Aris Munandar",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja III - Surveilans & Kesiapsiagaan",
          nama_anggota: "Yanto",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 5,
          foto_profil: null,
        },
        // Pokja IV - Promosi Kesehatan
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja IV - Promosi Kesehatan",
          nama_anggota: "Sulastri, S.Pd",
          jabatan: "Koordinator Pokja IV",
          is_bidan: false,
          urutan_tampil: 1,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja IV - Promosi Kesehatan",
          nama_anggota: "Titin Martini",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja IV - Promosi Kesehatan",
          nama_anggota: "Yuliana",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja IV - Promosi Kesehatan",
          nama_anggota: "Siti Aminah",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja IV - Promosi Kesehatan",
          nama_anggota: "Nunung Nurjanah",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 5,
          foto_profil: null,
        },
        // Pokja V - Kesehatan Lingkungan
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja V - Kesehatan Lingkungan",
          nama_anggota: "Ir. Sukamto",
          jabatan: "Koordinator Pokja V",
          is_bidan: false,
          urutan_tampil: 1,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja V - Kesehatan Lingkungan",
          nama_anggota: "Budi Santoso",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 2,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja V - Kesehatan Lingkungan",
          nama_anggota: "Gunawan",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 3,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja V - Kesehatan Lingkungan",
          nama_anggota: "Rahmat Hidayat",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 4,
          foto_profil: null,
        },
        {
          kategori_organisasi: "FKD",
          kelompok_pokja: "Pokja V - Kesehatan Lingkungan",
          nama_anggota: "Slamet Riyadi",
          jabatan: "Anggota",
          is_bidan: false,
          urutan_tampil: 5,
          foto_profil: null,
        },
      ];

      const allInitialMembers = [...pkdInitial, ...fkdInitial];
      const initialGroups: {
        kategori_organisasi: string;
        kelompok_pokja: string;
        urutan_kelompok: number;
      }[] = [];
      const orderCounter: Record<string, number> = { PKD: 0, FKD: 0 };
      const seenGroupKeys = new Set<string>();

      for (const item of allInitialMembers) {
        const key = `${item.kategori_organisasi}:${item.kelompok_pokja}`;
        if (!seenGroupKeys.has(key)) {
          seenGroupKeys.add(key);
          orderCounter[item.kategori_organisasi] =
            (orderCounter[item.kategori_organisasi] || 0) + 1;
          initialGroups.push({
            kategori_organisasi: item.kategori_organisasi,
            kelompok_pokja: item.kelompok_pokja,
            urutan_kelompok: orderCounter[item.kategori_organisasi]!,
          });
        }
      }

      await prisma.$transaction(async (tx) => {
        await tx.struktur_organisasi_kelompok.createMany({
          data: initialGroups,
          skipDuplicates: true,
        });
        await tx.struktur_organisasi.createMany({
          data: allInitialMembers,
        });
      });
    } catch (error) {
      console.error("Gagal melakukan inisialisasi awal data struktur organisasi:", error);
    } finally {
      ensureInitialPromise = null;
    }
  })();

  return ensureInitialPromise;
}

// ─── Query List Struktur Organisasi ───────────────────────────────────────────

export async function getStrukturOrganisasiList(
  kategori?: KategoriOrganisasi,
): Promise<StrukturOrganisasiItem[]> {
  await ensureInitialStrukturData();

  const rows = await prisma.struktur_organisasi.findMany({
    where: kategori ? { kategori_organisasi: kategori } : {},
    orderBy: [{ kelompok_pokja: "asc" }, { urutan_tampil: "asc" }, { id: "asc" }],
  });

  const items: StrukturOrganisasiItem[] = rows.map(mapRowToStrukturItem);

  return overlayBidanProfile(items);
}

// ─── Query Grouped Struktur Organisasi ────────────────────────────────────────

export async function getStrukturOrganisasiGrouped(
  kategori: KategoriOrganisasi,
): Promise<KelompokOrganisasiGroup[]> {
  await ensureInitialStrukturData();

  const [kelompokRows, rows] = await Promise.all([
    prisma.struktur_organisasi_kelompok.findMany({
      where: { kategori_organisasi: kategori },
      orderBy: [{ urutan_kelompok: "asc" }, { id: "asc" }],
    }),
    prisma.struktur_organisasi.findMany({
      where: { kategori_organisasi: kategori },
      orderBy: [{ kelompok_pokja: "asc" }, { urutan_tampil: "asc" }, { id: "asc" }],
    }),
  ]);

  const items = await overlayBidanProfile(rows.map(mapRowToStrukturItem));
  return buildGroupedStruktur(
    kelompokRows.map((g) => g.kelompok_pokja),
    items,
  );
}

// ─── Batch Save Dynamic Builder ───────────────────────────────────────────────

export async function saveStrukturOrganisasiBatch(
  kategori: KategoriOrganisasi,
  groups: {
    kelompok_pokja: string;
    urutan_kelompok: number;
    anggota: AnggotaStrukturInput[];
  }[],
): Promise<KelompokOrganisasiGroup[]> {
  // Urutkan kelompok sesuai urutan_kelompok secara stabil dan validasi keunikan nama
  const orderedGroups = groups
    .map((g, idx) => ({
      kelompok_pokja: g.kelompok_pokja.trim(),
      urutan_kelompok: g.urutan_kelompok ?? idx + 1,
      anggota: g.anggota,
      originalIdx: idx,
    }))
    .sort(
      (a, b) => a.urutan_kelompok - b.urutan_kelompok || a.originalIdx - b.originalIdx,
    );

  const seenNames = new Set<string>();
  for (const g of orderedGroups) {
    if (!g.kelompok_pokja) {
      throw new Error("Nama kelompok tidak boleh kosong.");
    }
    if (seenNames.has(g.kelompok_pokja)) {
      throw new Error(`Nama kelompok "${g.kelompok_pokja}" duplikat pada kategori ${kategori}.`);
    }
    seenNames.add(g.kelompok_pokja);
  }

  const { updatedGroups, orphanedPhotos } = await prisma.$transaction(async (tx) => {
    const previousRows = await tx.struktur_organisasi.findMany({
      where: { kategori_organisasi: kategori },
      select: { foto_profil: true, is_bidan: true },
    });

    // Delete all existing groups & members for this category
    await tx.struktur_organisasi_kelompok.deleteMany({
      where: { kategori_organisasi: kategori },
    });
    await tx.struktur_organisasi.deleteMany({
      where: { kategori_organisasi: kategori },
    });

    // Persist all groups (including groups with anggota: [])
    if (orderedGroups.length > 0) {
      await tx.struktur_organisasi_kelompok.createMany({
        data: orderedGroups.map((g, gIdx) => ({
          kategori_organisasi: kategori,
          kelompok_pokja: g.kelompok_pokja,
          urutan_kelompok: gIdx + 1,
        })),
      });
    }

    // Prepare insert rows
    const insertData: {
      kategori_organisasi: string;
      kelompok_pokja: string;
      nama_anggota: string;
      jabatan: string;
      is_bidan: boolean;
      urutan_tampil: number;
      foto_profil: string | null;
      nik: string | null;
      no_hp: string | null;
    }[] = [];

    // Fetch bidan info for is_bidan rows to ensure consistent database snapshot
    const bidan = await tx.bidan.findFirst({
      orderBy: { id: "asc" },
      select: { nama_bidan: true, foto_profil: true },
    });

    const retainedPhotos = new Set<string>();

    for (const group of orderedGroups) {
      group.anggota.forEach((member, mIdx) => {
        const isBidan = Boolean(member.is_bidan);
        const foto = isBidan && bidan?.foto_profil ? bidan.foto_profil : member.foto_profil || null;
        if (foto) retainedPhotos.add(foto);
        insertData.push({
          kategori_organisasi: kategori,
          kelompok_pokja: group.kelompok_pokja,
          nama_anggota: isBidan && bidan ? bidan.nama_bidan : member.nama_anggota.trim(),
          jabatan: member.jabatan.trim(),
          is_bidan: isBidan,
          urutan_tampil: member.urutan_tampil || mIdx + 1,
          foto_profil: foto,
          nik: member.nik?.trim() || null,
          no_hp: member.no_hp?.trim() || null,
        });
      });
    }

    if (insertData.length > 0) {
      await tx.struktur_organisasi.createMany({
        data: insertData,
      });
    }

    // Cari foto struktur yatim yang tidak lagi dipakai di kategori ini maupun kategori lain
    const otherCatRows = await tx.struktur_organisasi.findMany({
      where: { kategori_organisasi: { not: kategori } },
      select: { foto_profil: true },
    });
    for (const row of otherCatRows) {
      if (row.foto_profil) retainedPhotos.add(row.foto_profil);
    }

    const orphaned = previousRows
      .filter((r) => !r.is_bidan && r.foto_profil)
      .map((r) => r.foto_profil as string)
      .filter(
        (foto) =>
          !retainedPhotos.has(foto) &&
          !foto.includes("/uploads/bidan/") &&
          !foto.includes("/bidan/"),
      );

    // Return updated grouped structure
    const updatedRows = await tx.struktur_organisasi.findMany({
      where: { kategori_organisasi: kategori },
      orderBy: [{ urutan_tampil: "asc" }, { id: "asc" }],
    });

    return {
      updatedGroups: buildGroupedStruktur(
        orderedGroups.map((g) => g.kelompok_pokja),
        updatedRows.map(mapRowToStrukturItem),
      ),
      orphanedPhotos: Array.from(new Set(orphaned)),
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });

  // Hapus file yatim hanya setelah transaksi berhasil commit
  for (const fotoPath of orphanedPhotos) {
    await deleteUploadedFile(fotoPath).catch((err) => {
      console.warn("[saveStrukturOrganisasiBatch] Gagal menghapus file yatim:", err);
    });
  }

  return updatedGroups;
}

// ─── Single Member Operations ─────────────────────────────────────────────────

export async function createStrukturAnggota(
  data: AnggotaStrukturInput,
): Promise<StrukturOrganisasiItem> {
  let namaAnggota = data.nama_anggota.trim();
  let fotoProfil = data.foto_profil ?? null;

  if (data.is_bidan) {
    const bidan = await prisma.bidan.findFirst({
      orderBy: { id: "asc" },
      select: { nama_bidan: true, foto_profil: true },
    });
    if (bidan) {
      namaAnggota = bidan.nama_bidan;
      fotoProfil = bidan.foto_profil;
    }
  }

  const row = await prisma.struktur_organisasi.create({
    data: {
      kategori_organisasi: data.kategori_organisasi,
      kelompok_pokja: data.kelompok_pokja.trim(),
      nama_anggota: namaAnggota,
      jabatan: data.jabatan.trim(),
      is_bidan: data.is_bidan,
      urutan_tampil: data.urutan_tampil,
      foto_profil: fotoProfil,
      nik: data.nik?.trim() || null,
      no_hp: data.no_hp?.trim() || null,
    },
  });

  return mapRowToStrukturItem(row);
}

export async function updateStrukturAnggota(
  id: number,
  data: Partial<AnggotaStrukturInput>,
): Promise<StrukturOrganisasiItem> {
  const existing = await prisma.struktur_organisasi.findUniqueOrThrow({
    where: { id },
  });

  let namaAnggota = data.nama_anggota !== undefined ? data.nama_anggota.trim() : existing.nama_anggota;
  let fotoProfil = data.foto_profil !== undefined ? data.foto_profil : existing.foto_profil;
  const isBidan = data.is_bidan !== undefined ? data.is_bidan : existing.is_bidan;

  if (isBidan) {
    const bidan = await prisma.bidan.findFirst({
      orderBy: { id: "asc" },
      select: { nama_bidan: true, foto_profil: true },
    });
    if (bidan) {
      namaAnggota = bidan.nama_bidan;
      fotoProfil = bidan.foto_profil;
    }
  }

  const row = await prisma.struktur_organisasi.update({
    where: { id },
    data: {
      ...(data.kelompok_pokja !== undefined ? { kelompok_pokja: data.kelompok_pokja.trim() } : {}),
      nama_anggota: namaAnggota,
      ...(data.jabatan !== undefined ? { jabatan: data.jabatan.trim() } : {}),
      is_bidan: isBidan,
      ...(data.urutan_tampil !== undefined ? { urutan_tampil: data.urutan_tampil } : {}),
      foto_profil: fotoProfil,
      ...(data.nik !== undefined ? { nik: data.nik?.trim() || null } : {}),
      ...(data.no_hp !== undefined ? { no_hp: data.no_hp?.trim() || null } : {}),
    },
  });

  if (
    data.foto_profil !== undefined &&
    existing.foto_profil &&
    existing.foto_profil !== data.foto_profil &&
    !existing.foto_profil.includes("/uploads/bidan/") &&
    !existing.foto_profil.includes("/bidan/")
  ) {
    await deleteUploadedFile(existing.foto_profil);
  }

  return mapRowToStrukturItem(row);
}

export async function deleteStrukturAnggota(id: number): Promise<void> {
  const existing = await prisma.struktur_organisasi.findUnique({
    where: { id },
    select: { foto_profil: true },
  });

  await prisma.struktur_organisasi.delete({
    where: { id },
  });

  if (
    existing?.foto_profil &&
    !existing.foto_profil.includes("/uploads/bidan/") &&
    !existing.foto_profil.includes("/bidan/")
  ) {
    await deleteUploadedFile(existing.foto_profil);
  }
}
