import "server-only";

import prisma from "@/lib/prisma";
import { hitungDerivedWarga } from "@/lib/usia";
import { getKategoriPelayananUtama, type SasaranIndividu } from "@/lib/skrining";
import { getAturanStatusUsiaAktif } from "@/server/status-usia";

export interface JadwalTerdekatData {
  id: number;
  hari: string;
  tanggal: string; // ISO date YYYY-MM-DD
  jam_buka: string; // HH:mm
  jam_tutup: string; // HH:mm
  rw: string;
}

export interface SasaranSummaryData {
  k2Count: number;
  k2Percentage: number;
  k3Count: number;
  k3Percentage: number;
}

export interface BerandaStatsData {
  totalWarga: number;
  jadwalTerdekat: JadwalTerdekatData | null;
  sasaranSummary: SasaranSummaryData;
}

interface JadwalPosyanduRaw {
  id: number;
  hari: string;
  tanggal: Date;
  jam_buka: Date;
  jam_tutup: Date;
  rw: string;
  created_at: Date;
}

export function formatTimeString(
  timeInput: Date | string | unknown,
  fallback: string = "08.00"
): string {
  if (!timeInput) {
    return fallback;
  }

  if (timeInput instanceof Date) {
    if (isNaN(timeInput.getTime())) {
      return fallback;
    }
    const hours = String(timeInput.getUTCHours()).padStart(2, "0");
    const minutes = String(timeInput.getUTCMinutes()).padStart(2, "0");
    return `${hours}.${minutes}`;
  }

  if (typeof timeInput === "string") {
    const match = timeInput.match(/(\d{1,2})[:.](\d{2})/);
    if (match && match[1] && match[2]) {
      const h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      if (h >= 0 && h < 24 && m >= 0 && m < 60) {
        return `${String(h).padStart(2, "0")}.${String(m).padStart(2, "0")}`;
      }
    }
  }

  return fallback;
}

function formatDateString(date: Date | string): string {
  if (typeof date === "string") {
    const trimmed = date.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      return trimmed;
    }
  }
  const d = typeof date === "string" ? new Date(date) : date;
  if (!d || isNaN(d.getTime())) return "";

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

// Cache in-memory server (60 detik) untuk melayani lonjakan pengunjung publik tanpa membebani database
const STATS_CACHE_TTL_MS = 60 * 1000;

interface CacheEntry {
  data: BerandaStatsData;
  expiresAt: number;
}

let cachedStats: CacheEntry | null = null;
let inflightFetch: Promise<BerandaStatsData> | null = null;

/**
 * Reset cache in-memory statistik beranda secara eksplisit bila ada mutasi data.
 */
export function clearBerandaStatsCache(): void {
  cachedStats = null;
}

/**
 * Pengambilan statistik aktual dari database menggunakan agregasi/pengelompokan efisien.
 */
async function fetchBerandaStatsDirectly(): Promise<BerandaStatsData> {
  // 1. Total Warga Aktif & Data untuk Sasaran Individu (§3.6 & §3.12)
  // Menggunakan groupBy pada level database untuk menghindari pengambilan ribuan baris data mentah ke memori
  const [groups, aturanAktif] = await Promise.all([
    prisma.master_warga.groupBy({
      by: ["tanggal_lahir", "jenis_kelamin", "status_medis", "tanggal_meninggal"],
      where: { status_keaktifan_warga: "AKTIF" },
      _count: { _all: true },
    }),
    getAturanStatusUsiaAktif(),
  ]);

  let totalWarga = 0;
  let k2Count = 0;
  let k3Count = 0;

  for (const g of groups) {
    const count = g._count._all;
    totalWarga += count;

    const derived = hitungDerivedWarga(
      g.tanggal_lahir,
      g.tanggal_meninggal,
      g.status_medis,
      g.jenis_kelamin,
      aturanAktif,
    );

    const category = getKategoriPelayananUtama(derived.sasaran_individu as SasaranIndividu);
    if (category === "K2") {
      k2Count += count;
    } else {
      k3Count += count;
    }
  }

  const k2Percentage = totalWarga > 0 ? Math.round((k2Count / totalWarga) * 100) : 0;
  const k3Percentage = totalWarga > 0 ? 100 - k2Percentage : 0;

  // 2. Jadwal Posyandu Terdekat (§3.6, §3.12, _Global/02.md §12.3, §12.4, §17.1)
  let jadwalTerdekat: JadwalTerdekatData | null = null;

  try {
    const upcoming = await prisma.$queryRaw<JadwalPosyanduRaw[]>`
      SELECT id, hari, tanggal, jam_buka, jam_tutup, rw, created_at
      FROM "jadwal_posyandu"
      WHERE ("tanggal" + "jam_tutup") >= (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
      ORDER BY "tanggal" ASC, "jam_buka" ASC, "created_at" ASC
      LIMIT 1
    `;

    if (upcoming && upcoming.length > 0 && upcoming[0]) {
      const j = upcoming[0];
      jadwalTerdekat = {
        id: j.id,
        hari: String(j.hari),
        tanggal: formatDateString(j.tanggal),
        jam_buka: formatTimeString(j.jam_buka),
        jam_tutup: formatTimeString(j.jam_tutup),
        rw: j.rw,
      };
    }
  } catch (error) {
    console.error("Error querying upcoming jadwal_posyandu:", error);
    // Fallback gracefully without breaking
    jadwalTerdekat = null;
  }

  return {
    totalWarga,
    jadwalTerdekat,
    sasaranSummary: {
      k2Count,
      k2Percentage,
      k3Count,
      k3Percentage,
    },
  };
}

/**
 * §3.6 & §3.12 — Query data real-time untuk Kartu Informasi Beranda:
 * 1. Jumlah Total Warga Terdaftar (master_warga dengan status_keaktifan_warga = 'Aktif')
 * 2. Jadwal Posyandu Terdekat ((tanggal + jam_tutup) >= waktu sekarang Asia/Jakarta)
 * 3. Sasaran Individu (pembagian K2 vs K3 dari warga aktif)
 *
 * Dilengkapi proteksi in-memory cache 60 detik & promise deduplication untuk
 * mencegah overload database saat ribuan warga membuka beranda secara bersamaan.
 */
export async function getBerandaStats(): Promise<BerandaStatsData> {
  const now = Date.now();

  // 1. Sajikan dari memory cache jika masih dalam masa berlaku TTL 60 detik
  if (cachedStats && now < cachedStats.expiresAt) {
    return cachedStats.data;
  }

  // 2. Jika ada pemanggilan database yang sedang berlangsung (inflight), gabungkan promise (deduplication)
  if (inflightFetch) {
    return inflightFetch;
  }

  // 3. Jalankan pembaruan data statistik
  inflightFetch = fetchBerandaStatsDirectly()
    .then((stats) => {
      cachedStats = {
        data: stats,
        expiresAt: Date.now() + STATS_CACHE_TTL_MS,
      };
      return stats;
    })
    .catch((error) => {
      // Stale-while-error fallback: Jika database gagal merespons, tetap kembalikan data cache terakhir
      if (cachedStats) {
        console.warn("Serving stale beranda stats cache due to database error:", error);
        return cachedStats.data;
      }
      throw error;
    })
    .finally(() => {
      inflightFetch = null;
    });

  return inflightFetch;
}
