/**
 * Cron/Scheduler Functions — Retensi dan Pembersihan Arsip
 * server-only
 *
 * Fungsi ini dijalankan oleh:
 *   - Cron Job eksternal (mis. pg_cron, system cron), atau
 *   - Endpoint internal terlindungi yang dipanggil secara terjadwal.
 *
 * Spesifikasi (§7.4):
 *   - Arsip riwayat_penugasan yang berusia lebih dari 2 tahun wajib dibersihkan.
 *   - created_at digunakan sebagai penanda waktu pembentukan formasi.
 */

import "server-only";

import { revalidatePath } from "next/cache";
import prisma from "@/lib/prisma";
import { clearBerandaStatsCache } from "@/server/beranda";
import {
  fallbackExpiredActiveQueues,
  recoverMissedScheduledTransitions,
  resetExpiredWaitingQueues,
} from "@/server/queue";

/**
 * Menghapus arsip riwayat_penugasan yang created_at-nya lebih dari 2 tahun lalu.
 *
 * Ketentuan:
 *   - Formasi aktif (created_at terbaru) TIDAK boleh dihapus meskipun sudah 2 tahun.
 *   - Hanya formasi historis/arsip yang menjadi target pembersihan.
 *   - Kader yang berstatus Nonaktif tetap tidak berdampak pada retensi histori.
 *
 * Mengembalikan jumlah baris yang dihapus.
 */
export async function cleanupArsipPenugasan(): Promise<{
  dihapus: number;
  waktuEksekusi: Date;
}> {
  const batasRetensi = new Date();
  // 2 tahun ke belakang dari saat ini
  batasRetensi.setFullYear(batasRetensi.getFullYear() - 2);

  // Cari identitas formasi aktif terbaru agar tidak ikut terhapus
  const formasiTerbaru = await prisma.riwayat_penugasan.findFirst({
    orderBy: { created_at: "desc" },
    select: { formasi_id: true, created_at: true },
  });

  // Bangun kondisi exclusi formasi aktif (utamakan formasi_id bila tersedia)
  const whereClause = formasiTerbaru
    ? formasiTerbaru.formasi_id
      ? {
          created_at: { lt: batasRetensi },
          NOT: { formasi_id: formasiTerbaru.formasi_id },
        }
      : {
          created_at: {
            lt: batasRetensi,
            not: formasiTerbaru.created_at,
          },
        }
    : {
        created_at: {
          lt: batasRetensi,
        },
      };

  const hasil = await prisma.riwayat_penugasan.deleteMany({
    where: whereClause,
  });

  return {
    dihapus: hasil.count,
    waktuEksekusi: new Date(),
  };
}

/**
 * Reset Harian Antrean (00.00)
 * Sesuai spesifikasi (10.8 dan 17.2):
 * Memproses record riwayat_pendaftaran berstatus MENUNGGU menjadi DILEWATI
 * dan mengisi waktu_dilewati dengan waktu eksekusi.
 */
export async function resetAntreanHarian(): Promise<{
  diupdate: number;
  waktuEksekusi: Date;
}> {
  const waktuEksekusi = new Date();
  const diupdate = await resetExpiredWaitingQueues();
  return { diupdate, waktuEksekusi };
}
/**
 * Fallback Harian Antrean (02.00)
 * Sesuai spesifikasi (10.8 dan 17.2):
 * Memproses record riwayat_pendaftaran berstatus DIPANGGIL atau SEDANG_DIPERIKSA
 * menjadi DILEWATI dan mengisi waktu_dilewati dengan waktu eksekusi.
 */
export async function fallbackAntreanHarian(): Promise<{
  diupdate: number;
  waktuEksekusi: Date;
}> {
  const waktuEksekusi = new Date();
  // Pastikan jendela toleransi 02.00 WIB dipatuhi (aman bila cron Vercel Hobby berjalan 00.00 WIB)
  const currentWibHour = Number(
    new Intl.DateTimeFormat("en-GB", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      hourCycle: "h23",
    }).format(waktuEksekusi),
  );
  if (currentWibHour < 2) {
    return { diupdate: 0, waktuEksekusi };
  }
  const diupdate = await fallbackExpiredActiveQueues();
  return { diupdate, waktuEksekusi };
}

/**
 * Pemulihan Transisi Antrean yang Terlewat (§17.2)
 * Mengeksekusi transisi yang belum terlaksana jika server/cron terlewat pada 00.00 atau 02.00.
 */
export async function recoverAntreanHarian(): Promise<{
  waitingReset: number;
  fallbackActive: number;
  waktuEksekusi: Date;
}> {
  const waktuEksekusi = new Date();
  const hasil = await recoverMissedScheduledTransitions(waktuEksekusi);
  return { ...hasil, waktuEksekusi };
}
/**
 * Pembersihan Log Aktivitas (§16.5, §13.7)
 * Log aktivitas wajib mendukung pembersihan otomatis dengan retensi 2 tahun.
 * Acuan utama: waktu_aktivitas (§13.7).
 *
 * Mengembalikan jumlah baris yang dihapus.
 */
export async function cleanupLogAktivitas(): Promise<{
  dihapus: number;
  waktuEksekusi: Date;
}> {
  const waktuEksekusi = new Date();
  const batasRetensi = new Date();
  // 2 tahun ke belakang dari saat ini
  batasRetensi.setFullYear(batasRetensi.getFullYear() - 2);

  const hasil = await prisma.log_aktivitas.deleteMany({
    where: {
      waktu_aktivitas: {
        lt: batasRetensi,
      },
    },
  });

  return {
    dihapus: hasil.count,
    waktuEksekusi,
  };
}

/**
 * Auto-delete Jadwal Posyandu
 * Sesuai spesifikasi (12.3 dan 17.2):
 * Jadwal wajib dihapus otomatis (auto-delete) apabila batas waktu operasional 
 * berdasarkan kombinasi tanggal dan jam_tutup telah terlewati.
 */
export async function cleanupJadwalPosyandu(): Promise<{
  dihapus: number;
  waktuEksekusi: Date;
}> {
  const waktuEksekusi = new Date();
  
  // Karena jam_tutup tipe TIME dan tanggal tipe DATE di PostgreSQL,
  // kita dapat membandingkan (tanggal + jam_tutup) secara langsung dengan timezone Asia/Jakarta.
  const result = await prisma.$executeRaw`
    DELETE FROM "jadwal_posyandu"
    WHERE ("tanggal" + "jam_tutup") < (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Jakarta')
  `;
  const dihapus = Number(result);

  if (dihapus > 0) {
    clearBerandaStatsCache();
    try {
      revalidatePath("/");
    } catch (err) {
      console.warn("revalidatePath skipped in current context:", err);
    }
  }

  return {
    dihapus,
    waktuEksekusi
  };
}
