import "server-only";

import prisma from "@/lib/prisma";
import {
  formasiPenugasanSchema,
  simpanRevisiRollingSchema,
  URUTAN_SLOT_PENUGASAN,
  type FormasiPenugasanInput,
  type SimpanRevisiRollingInput,
  type SlotPenugasanCanonical,
} from "@/lib/validations/kader";
import { type tugas_kader, status_keaktifan_kader } from "@prisma/client";

/**
 * Mapping dua arah antara string label UI canonical dan Prisma tugas_kader enum.
 */
export const TUGAS_LABEL_TO_ENUM: Record<string, tugas_kader> = {
  "Meja Pendaftaran": "MEJA_PENDAFTARAN" as tugas_kader,
  "Meja Kluster 2": "MEJA_KLUSTER_2" as tugas_kader,
  "Meja Kluster 3": "MEJA_KLUSTER_3" as tugas_kader,
  "Pemeriksaan 1": "PEMERIKSAAN_1" as tugas_kader,
  "Pemeriksaan 2": "PEMERIKSAAN_2" as tugas_kader,
  "Status Cadangan": "STATUS_CADANGAN" as tugas_kader,
  MEJA_PENDAFTARAN: "MEJA_PENDAFTARAN" as tugas_kader,
  MEJA_KLUSTER_2: "MEJA_KLUSTER_2" as tugas_kader,
  MEJA_KLUSTER_3: "MEJA_KLUSTER_3" as tugas_kader,
  PEMERIKSAAN_1: "PEMERIKSAAN_1" as tugas_kader,
  PEMERIKSAAN_2: "PEMERIKSAAN_2" as tugas_kader,
  STATUS_CADANGAN: "STATUS_CADANGAN" as tugas_kader,
};

export const TUGAS_ENUM_TO_LABEL: Record<string, SlotPenugasanCanonical> = {
  MEJA_PENDAFTARAN: "Meja Pendaftaran",
  MEJA_KLUSTER_2: "Meja Kluster 2",
  MEJA_KLUSTER_3: "Meja Kluster 3",
  PEMERIKSAAN_1: "Pemeriksaan 1",
  PEMERIKSAAN_2: "Pemeriksaan 2",
  STATUS_CADANGAN: "Status Cadangan",
};

export interface PenugasanKaderItem {
  id: number;
  kader_id: number | null;
  nama_kader_snapshot: string;
  tugas: SlotPenugasanCanonical;
  tugas_enum: tugas_kader;
  created_at: Date;
  kader?: {
    id: number;
    nik: string | null;
    nama_kader: string;
    rt_rw: string;
    jabatan: string;
    foto_profil: string | null;
    status_keaktifan_kader: status_keaktifan_kader;
  } | null;
}

/**
 * Bobot urutan slot untuk pengurutan canonical (§3.3, §3.4).
 */
function getSlotWeight(tugas: string): number {
  const label = TUGAS_ENUM_TO_LABEL[tugas] || tugas;
  const idx = URUTAN_SLOT_PENUGASAN.indexOf(label as SlotPenugasanCanonical);
  return idx >= 0 ? idx : 999;
}

/**
 * Mengecek apakah timestamp tertentu berada pada tanggal kalender hari ini
 * berdasarkan zona waktu operasional (Asia/Jakarta).
 */
export function isHariIniJakarta(date: Date, now = new Date()): boolean {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(date) === formatter.format(now);
}

/**
 * Mendapatkan Jadwal Resmi Aktif (Formasi Terakhir Hari Ini) (§3.8, _Global/02.md §7.4).
 *
 * Sesuai Dokumen Spesifik §3.11 dan _Global/02.md §7.4:
 * - Formasi aktif adalah formasi resmi yang berhasil disimpan untuk hari operasional berjalan (hari ini di Asia/Jakarta).
 * - Seluruh record yang memiliki created_at sama merupakan satu kesatuan formasi.
 * - Formasi dari hari/kegiatan sebelumnya dianggap sebagai arsip lampau dan dikembalikan kosong ([]),
 *   sehingga antarmuka kembali ke kondisi awal (empty state §3.14).
 * - Dikembalikan terurut canonical: Meja Pendaftaran -> Kluster 2 -> Kluster 3 ->
 *   Pemeriksaan 1 -> Pemeriksaan 2 -> Status Cadangan.
 */
export async function getFormasiAktif(): Promise<PenugasanKaderItem[]> {
  const formasiTerbaru = await prisma.riwayat_penugasan.findFirst({
    orderBy: { created_at: "desc" },
    select: { created_at: true },
  });

  if (!formasiTerbaru) {
    return [];
  }

  // Jika formasi terbaru bukan dari hari operasional hari ini (Asia/Jakarta),
  // formasi tersebut adalah arsip lampau dan bukan formasi aktif hari ini.
  if (!isHariIniJakarta(formasiTerbaru.created_at)) {
    return [];
  }

  const records = await prisma.riwayat_penugasan.findMany({
    where: {
      created_at: formasiTerbaru.created_at,
    },
    include: {
      kader: {
        select: {
          id: true,
          nik: true,
          nama_kader: true,
          rt_rw: true,
          jabatan: true,
          foto_profil: true,
          status_keaktifan_kader: true,
        },
      },
    },
    orderBy: { id: "asc" },
  });

  // Sort canonical berdasarkan urutan slot (§3.3, §3.4)
  const sorted = records.sort((a, b) => {
    const wA = getSlotWeight(a.tugas);
    const wB = getSlotWeight(b.tugas);
    if (wA !== wB) return wA - wB;
    return a.id - b.id;
  });

  return sorted.map((r) => ({
    id: r.id,
    kader_id: r.kader_id,
    nama_kader_snapshot: r.nama_kader_snapshot,
    tugas: (TUGAS_ENUM_TO_LABEL[r.tugas] || r.tugas) as SlotPenugasanCanonical,
    tugas_enum: r.tugas,
    created_at: r.created_at,
    kader: r.kader,
  }));
}

/**
 * Mengambil formasi penugasan terakhir dari database (tanpa batasan hari ini),
 * digunakan sebagai titik acuan urutan rotasi sekuensial (+1 langkah) (§3.2).
 */
export async function getFormasiAcuanTerakhir(
  rw?: string
): Promise<PenugasanKaderItem[]> {
  let whereClause: {
    kader?: {
      OR: Array<{ rt_rw: { endsWith: string } }>;
    };
  } = {};

  if (rw && rw.trim()) {
    const rwClean = rw.replace(/^rw\s*/i, "").trim();
    const rwPadded = rwClean.padStart(2, "0");
    const rwUnpadded = String(parseInt(rwClean, 10));
    whereClause = {
      kader: {
        OR: [
          { rt_rw: { endsWith: `/${rwPadded}` } },
          { rt_rw: { endsWith: `/${rwUnpadded}` } },
        ],
      },
    };
  }

  const formasiTerbaru = await prisma.riwayat_penugasan.findFirst({
    where: whereClause,
    orderBy: { created_at: "desc" },
    select: { created_at: true },
  });

  if (!formasiTerbaru) {
    return [];
  }

  const records = await prisma.riwayat_penugasan.findMany({
    where: {
      created_at: formasiTerbaru.created_at,
    },
    include: {
      kader: {
        select: {
          id: true,
          nik: true,
          nama_kader: true,
          rt_rw: true,
          jabatan: true,
          foto_profil: true,
          status_keaktifan_kader: true,
        },
      },
    },
    orderBy: { id: "asc" },
  });

  const sorted = records.sort((a, b) => {
    const wA = getSlotWeight(a.tugas);
    const wB = getSlotWeight(b.tugas);
    if (wA !== wB) return wA - wB;
    return a.id - b.id;
  });

  return sorted.map((r) => ({
    id: r.id,
    kader_id: r.kader_id,
    nama_kader_snapshot: r.nama_kader_snapshot,
    tugas: (TUGAS_ENUM_TO_LABEL[r.tugas] || r.tugas) as SlotPenugasanCanonical,
    tugas_enum: r.tugas,
    created_at: r.created_at,
    kader: r.kader,
  }));
}

/**
 * Mengambil Arsip Formasi Lampau (§3.13).
 */
export async function getArsipFormasi() {
  const formasiTerbaru = await prisma.riwayat_penugasan.findFirst({
    orderBy: { created_at: "desc" },
    select: { created_at: true },
  });

  if (!formasiTerbaru) {
    return [];
  }

  const isFormasiTerbaruHariIni = isHariIniJakarta(formasiTerbaru.created_at);

  const whereClause = isFormasiTerbaruHariIni
    ? {
      created_at: {
        lt: formasiTerbaru.created_at,
      },
    }
    : {};

  return prisma.riwayat_penugasan.findMany({
    where: whereClause,
    orderBy: { created_at: "desc" },
    include: {
      kader: {
        select: {
          id: true,
          nama_kader: true,
          nik: true,
          rt_rw: true,
          jabatan: true,
        },
      },
    },
  });
}



export interface RekomendasiRollingItem {
  kader_id: number | null;
  nama_kader_snapshot: string;
  tugas: SlotPenugasanCanonical;
  tugas_enum: tugas_kader;
  jabatan?: string;
  kader?: {
    id: number;
    nik: string | null;
    nama_kader: string;
    rt_rw: string;
    jabatan: string;
    foto_profil: string | null;
  } | null;
}

export interface HasilRekomendasiRolling {
  formasi: RekomendasiRollingItem[];
  warning?: string;
  jumlahKaderAktif: number;
  jumlahSlot: number;
}

/**
 * Menghitung Rekomendasi Formasi Rolling Tugas Secara Deterministik (§3.2, §3.3, §3.4, §3.5, §3.7, §3.12).
 *
 * Algoritma:
 * 1. Hanya kader Aktif yang diikutsertakan. Kader Nonaktif (soft delete) wajib dikecualikan (§2.4, §6.10).
 * 2. Urutan slot penugasan canonical (§3.3):
 *    Slot 0: Meja Pendaftaran
 *    Slot 1: Meja Kluster 2
 *    Slot 2: Meja Kluster 3
 *    Slot 3: Pemeriksaan 1 (pendamping Kluster 2, §3.4)
 *    Slot 4: Pemeriksaan 2 (pendamping Kluster 3, §3.4)
 *    Slot >= 5: Status Cadangan (§3.5)
 * 3. Kekurangan kader (< 5 kader): Peringatan slot kosong ditampilkan, dan slot kosong
 *    dibiarkan tanpa kader (kader_id: null, snapshot: '-') tanpa menentukan perangkapan tugas sendiri (§3.5).
 * 4. Kondisi awal (belum ada formasi):
 *    - Kader diurutkan secara deterministik (id ASC).
 * 5. Kondisi rolling berikutnya:
 *    - Pergeseran sekuensial (+1 langkah) dari posisi formasi acuan (§3.2).
 *    - Penanganan alur rotasi kader absen/sakit atau pengganti manual tetap mengacu pada
 *      urutan rotasi sekuensial (+1 langkah) (§3.12).
 * 6. Kader tanpa riwayat penugasan (§3.7):
 *    - Prioritas 1: Slot kosong.
 *    - Prioritas 2: Frekuensi penugasan terendah.
 */
export async function hitungRekomendasiRolling(
  rw?: string
): Promise<HasilRekomendasiRolling> {
  // 1. Ambil data master kader aktif (dengan filter RW jika disediakan)
  let whereKader: {
    status_keaktifan_kader: status_keaktifan_kader;
    OR?: Array<{ rt_rw: { endsWith: string } }>;
  } = {
    status_keaktifan_kader: status_keaktifan_kader.AKTIF,
  };

  if (rw && rw.trim()) {
    const rwClean = rw.replace(/^rw\s*/i, "").trim();
    const rwPadded = rwClean.padStart(2, "0");
    const rwUnpadded = String(parseInt(rwClean, 10));
    whereKader = {
      ...whereKader,
      OR: [
        { rt_rw: { endsWith: `/${rwPadded}` } },
        { rt_rw: { endsWith: `/${rwUnpadded}` } },
      ],
    };
  }

  const activeKaderList = await prisma.kader.findMany({
    where: whereKader,
    orderBy: { id: "asc" },
  });

  const jumlahKaderAktif = activeKaderList.length;
  if (jumlahKaderAktif === 0) {
    const rwLabel = rw ? (rw.toUpperCase().startsWith("RW") ? rw.toUpperCase() : `RW ${rw}`) : "";
    return {
      formasi: [],
      warning: rwLabel
        ? `Tidak ada kader aktif yang terdaftar di ${rwLabel}.`
        : "Tidak ada kader aktif yang terdaftar di sistem.",
      jumlahKaderAktif: 0,
      jumlahSlot: 0,
    };
  }

  const kaderMap = new Map(activeKaderList.map((k) => [k.id, k]));

  // 2. Ambil formasi acuan terakhir sebagai titik acuan rotasi sekuensial (§3.2)
  const currentFormasi = await getFormasiAcuanTerakhir(rw);

  // Tentukan 5 slot utama canonical
  const primarySlots: SlotPenugasanCanonical[] = [
    "Meja Pendaftaran",
    "Meja Kluster 2",
    "Meja Kluster 3",
    "Pemeriksaan 1",
    "Pemeriksaan 2",
  ];

  let warning: string | undefined;
  if (jumlahKaderAktif < 5) {
    warning = `Peringatan: Jumlah kader aktif (${jumlahKaderAktif}) tidak mencukupi untuk seluruh meja penugasan (minimal 5 slot). Terdapat slot kosong.`;
  }

  // 3. Kasus A: Belum ada formasi sebelumnya (First Rolling)
  if (currentFormasi.length === 0) {
    const items: RekomendasiRollingItem[] = [];

    // Isi 5 slot utama
    for (let i = 0; i < 5; i++) {
      const tugas = primarySlots[i]!;
      const kader = activeKaderList[i];

      items.push({
        kader_id: kader ? kader.id : null,
        nama_kader_snapshot: kader ? kader.nama_kader : "-",
        tugas,
        tugas_enum: TUGAS_LABEL_TO_ENUM[tugas]!,
        jabatan: kader?.jabatan,
        kader: kader || null,
      });
    }

    // Kader ke-6 dst masuk ke Status Cadangan (§3.5)
    for (let i = 5; i < activeKaderList.length; i++) {
      const kader = activeKaderList[i]!;
      items.push({
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: "Status Cadangan",
        tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
        jabatan: kader.jabatan,
        kader,
      });
    }

    return {
      formasi: items,
      warning,
      jumlahKaderAktif,
      jumlahSlot: items.length,
    };
  }

  // 4. Kasus B: Rolling berikutnya (+1 langkah rotasi sekuensial)
  // Urutan penugasan pada formasi acuan
  const baseSlots = currentFormasi.map((f) => ({
    kader_id: f.kader_id,
    tugas: f.tugas,
  }));

  // Hitung total posisi putaran rotasi: max(5, jumlah kader aktif)
  const totalPositions = Math.max(5, jumlahKaderAktif);

  // Buat array penugasan kosong sejumlah totalPositions
  const newAssignments: (RekomendasiRollingItem | null)[] = Array(
    totalPositions
  ).fill(null);

  // Cari kader aktif yang sebelumnya sudah memiliki slot di formasi acuan
  const assignedKaderIds = new Set<number>();

  // Geser setiap kader yang masih Aktif sebesar +1 langkah
  for (let oldIdx = 0; oldIdx < baseSlots.length; oldIdx++) {
    const slot = baseSlots[oldIdx]!;
    if (!slot.kader_id) continue;

    const kader = kaderMap.get(slot.kader_id);
    if (!kader) {
      // Kader telah Nonaktif / dihapus, abaikan dari rolling (§2.4, §6.10)
      continue;
    }

    if (assignedKaderIds.has(kader.id)) {
      // Kader ini telah dialokasikan, hindari duplikasi
      continue;
    }

    // Pergeseran sekuensial: (+1 langkah mod totalPositions)
    const newIdx = (oldIdx + 1) % totalPositions;

    let targetTask: SlotPenugasanCanonical;
    if (newIdx < 5) {
      targetTask = primarySlots[newIdx]!;
    } else {
      targetTask = "Status Cadangan";
    }

    // Jika slot target belum terisi
    if (!newAssignments[newIdx]) {
      newAssignments[newIdx] = {
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: targetTask,
        tugas_enum: TUGAS_LABEL_TO_ENUM[targetTask]!,
        jabatan: kader.jabatan,
        kader,
      };
      assignedKaderIds.add(kader.id);
    } else {
      // Jika terjadi tubrukan (misal akibat perubahan jumlah kader cadangan),
      // cari slot Status Cadangan terdekat yang masih kosong
      let placed = false;
      for (let j = 5; j < totalPositions; j++) {
        if (!newAssignments[j]) {
          newAssignments[j] = {
            kader_id: kader.id,
            nama_kader_snapshot: kader.nama_kader,
            tugas: "Status Cadangan",
            tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
            jabatan: kader.jabatan,
            kader,
          };
          assignedKaderIds.add(kader.id);
          placed = true;
          break;
        }
      }
      if (!placed) {
        // Fallback ke slot kosong manapun
        for (let j = 0; j < totalPositions; j++) {
          if (!newAssignments[j]) {
            const task = j < 5 ? primarySlots[j]! : "Status Cadangan";
            newAssignments[j] = {
              kader_id: kader.id,
              nama_kader_snapshot: kader.nama_kader,
              tugas: task,
              tugas_enum: TUGAS_LABEL_TO_ENUM[task]!,
              jabatan: kader.jabatan,
              kader,
            };
            assignedKaderIds.add(kader.id);
            break;
          }
        }
      }
    }
  }

  // 5. Tangani Kader Tanpa Riwayat Penugasan (§3.7)
  const unassignedActiveKader = activeKaderList.filter(
    (k) => !assignedKaderIds.has(k.id)
  );

  // Prioritas 1 (§3.7): Isi slot utama yang kosong (slot 0–4)
  for (let i = 0; i < 5 && unassignedActiveKader.length > 0; i++) {
    if (!newAssignments[i]) {
      const kader = unassignedActiveKader.shift()!;
      const task = primarySlots[i]!;
      newAssignments[i] = {
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: task,
        tugas_enum: TUGAS_LABEL_TO_ENUM[task]!,
        jabatan: kader.jabatan,
        kader,
      };
      assignedKaderIds.add(kader.id);
    }
  }

  // Prioritas 2 (§3.7): Tempatkan di posisi cadangan (frekuensi penugasan terendah)
  for (let i = 5; i < totalPositions && unassignedActiveKader.length > 0; i++) {
    if (!newAssignments[i]) {
      const kader = unassignedActiveKader.shift()!;
      newAssignments[i] = {
        kader_id: kader.id,
        nama_kader_snapshot: kader.nama_kader,
        tugas: "Status Cadangan",
        tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
        jabatan: kader.jabatan,
        kader,
      };
      assignedKaderIds.add(kader.id);
    }
  }

  // Jika masih ada kader yang belum teralokasi, tambahkan sebagai Status Cadangan
  while (unassignedActiveKader.length > 0) {
    const kader = unassignedActiveKader.shift()!;
    newAssignments.push({
      kader_id: kader.id,
      nama_kader_snapshot: kader.nama_kader,
      tugas: "Status Cadangan",
      tugas_enum: TUGAS_LABEL_TO_ENUM["Status Cadangan"]!,
      jabatan: kader.jabatan,
      kader,
    });
  }

  // Isi slot utama 0–4 yang masih belum terisi kader sebagai slot kosong (§3.5)
  for (let i = 0; i < 5; i++) {
    if (!newAssignments[i]) {
      const task = primarySlots[i]!;
      newAssignments[i] = {
        kader_id: null,
        nama_kader_snapshot: "-",
        tugas: task,
        tugas_enum: TUGAS_LABEL_TO_ENUM[task]!,
        kader: null,
      };
    }
  }

  // Filter nilai null yang tidak sengaja terbentuk dan susun canonical
  const finalFormasi = newAssignments
    .filter((item): item is RekomendasiRollingItem => item !== null)
    .sort((a, b) => getSlotWeight(a.tugas) - getSlotWeight(b.tugas));

  return {
    formasi: finalFormasi,
    warning,
    jumlahKaderAktif,
    jumlahSlot: finalFormasi.length,
  };
}

/**
 * Eksekusi Pemicu Rolling Tugas (§3.1, _Global/01.md §20.1, _Global/02.md §7.4, §16.2).
 *
 * Requirements:
 * - Menghitung rotasi sekuensial (+1 langkah).
 * - Diproses dalam Atomic Transaction (Prisma $transaction).
 * - Menetapkan satu nilai `created_at` yang sama persis sebagai Identitas Formasi.
 * - Menyimpan snapshot nama kader pada `nama_kader_snapshot`.
 * - Menolak kader Nonaktif.
 */
export async function eksekusiRollingTugas(rw?: string) {
  const rekomendasi = await hitungRekomendasiRolling(rw);
  if (rekomendasi.formasi.length === 0) {
    throw new Error(
      rekomendasi.warning || "Gagal melakukan rolling: tidak ada kader aktif."
    );
  }

  return prisma.$transaction(async (tx) => {
    const identitasFormasi = new Date();

    const insertData = rekomendasi.formasi.map((item) => ({
      kader_id: item.kader_id,
      nama_kader_snapshot: item.nama_kader_snapshot,
      tugas: item.tugas_enum,
      created_at: identitasFormasi,
    }));

    await tx.riwayat_penugasan.createMany({
      data: insertData,
    });

    return {
      message: "Rolling tugas berhasil dilakukan.",
      identitasFormasi,
      jumlahPenugasan: insertData.length,
      warning: rekomendasi.warning,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });
}

/**
 * Daftar Pilihan Kader Pengganti untuk Mode Edit Revisi Rolling (§3.6, §3.10).
 *
 * Mengelompokkan kader aktif ke dalam:
 * 1. `isRekomendasiCadangan`: Kader yang saat ini berada di Status Cadangan formasi aktif.
 * 2. `isLuarJadwal`: Kader aktif yang tidak bertugas pada formasi aktif saat ini.
 * 3. `tugasAktif`: Penugasan meja berjalan saat ini jika ada.
 */
export async function getPilihanKaderPengganti() {
  const activeKaderList = await prisma.kader.findMany({
    where: { status_keaktifan_kader: status_keaktifan_kader.AKTIF },
    orderBy: { nama_kader: "asc" },
  });

  const formasiAktif = await getFormasiAktif();

  const assignedMap = new Map<number, SlotPenugasanCanonical>();
  for (const item of formasiAktif) {
    if (item.kader_id) {
      assignedMap.set(item.kader_id, item.tugas);
    }
  }

  return activeKaderList.map((kader) => {
    const tugasAktif = assignedMap.get(kader.id);
    const isCadangan = tugasAktif === "Status Cadangan";
    const isLuarJadwal = !tugasAktif;

    return {
      id: kader.id,
      nik: kader.nik,
      nama_kader: kader.nama_kader,
      jabatan: kader.jabatan,
      rt_rw: kader.rt_rw,
      foto_profil: kader.foto_profil,
      tugasAktif: tugasAktif || null,
      isRekomendasiCadangan: isCadangan,
      isLuarJadwal,
    };
  });
}

/**
 * Menyimpan Hasil Revisi Rolling (§3.11, §3.12, _Global/02.md §7.4, §16.2).
 *
 * Requirements:
 * - Menjalankan validasi formasi melalui Zod.
 * - Menggunakan Atomic Transaction ($transaction).
 * - Validasi versi / formasi aktif terakhir atomik untuk mencegah menimpa formasi yang lebih baru.
 * - Membentuk Identitas Formasi baru melalui `created_at` tunggal.
 * - Menyimpan snapshot nama kader (`nama_kader_snapshot`).
 * - Formasi lama tetap tersimpan sebagai arsip riwayat (§3.11, §3.13).
 */
export async function simpanRevisiRolling(payload: SimpanRevisiRollingInput) {
  const validated = simpanRevisiRollingSchema.parse(payload);

  return prisma.$transaction(async (tx) => {
    // 1. Validasi Concurrency Formasi Aktif Terakhir (§3.11)
    if (validated.acuanCreatedAt) {
      const acuanDate = new Date(validated.acuanCreatedAt);
      const latestFormasi = await tx.riwayat_penugasan.findFirst({
        orderBy: { created_at: "desc" },
        select: { created_at: true },
      });

      if (
        latestFormasi &&
        Math.abs(latestFormasi.created_at.getTime() - acuanDate.getTime()) > 1000
      ) {
        throw new Error(
          "Formasi penugasan telah diperbarui oleh operasi lain. Silakan muat ulang halaman sebelum menyimpan revisi."
        );
      }
    }

    // 2. Ambil master data kader untuk validasi keaktifan dan snapshot nama
    const kaderIds = validated.formasi
      .map((item) => item.kader_id)
      .filter((id): id is number => typeof id === "number" && id > 0);

    const kaderList =
      kaderIds.length > 0
        ? await tx.kader.findMany({
          where: { id: { in: kaderIds } },
        })
        : [];

    const kaderMap = new Map(kaderList.map((k) => [k.id, k]));

    // 3. Siapkan satu identitas formasi tunggal pada awal transaksi
    const identitasFormasi = new Date();

    const insertData = validated.formasi.map((item) => {
      if (item.kader_id) {
        const kader = kaderMap.get(item.kader_id);
        if (!kader) {
          throw new Error(`Kader dengan ID ${item.kader_id} tidak ditemukan.`);
        }
        if (kader.status_keaktifan_kader === status_keaktifan_kader.NONAKTIF) {
          throw new Error(
            `Kader '${kader.nama_kader}' berstatus Nonaktif dan tidak dapat ditugaskan.`
          );
        }

        return {
          kader_id: item.kader_id,
          nama_kader_snapshot: kader.nama_kader,
          tugas: TUGAS_LABEL_TO_ENUM[item.tugas] || (item.tugas as tugas_kader),
          created_at: identitasFormasi,
        };
      }

      // Slot kosong (misal kader < 5) (§3.5)
      return {
        kader_id: null,
        nama_kader_snapshot: "-",
        tugas: TUGAS_LABEL_TO_ENUM[item.tugas] || (item.tugas as tugas_kader),
        created_at: identitasFormasi,
      };
    });

    await tx.riwayat_penugasan.createMany({
      data: insertData,
    });

    return {
      message: "Formasi hasil revisi berhasil disimpan sebagai jadwal resmi.",
      identitasFormasi,
      jumlahPenugasan: insertData.length,
    };
  }, {
    maxWait: 15000,
    timeout: 30000,
  });
}

/**
 * Alias kompatibilitas untuk `buatFormasiPenugasan` yang sudah ada sebelumnya.
 */
export async function buatFormasiPenugasan(payload: FormasiPenugasanInput) {
  const validated = formasiPenugasanSchema.parse(payload);
  return simpanRevisiRolling({
    formasi: validated.formasi,
  });
}

