import "server-only";

import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { kirimWebPushBidan } from "@/server/push-notification";

/**
 * Mengirim notifikasi yang dirutekan secara spesifik dan eksklusif
 * kepada akun/modul Bidan (_Spesifik/Bidan_Dashboard.md §2.3.3 & _Global/02.md §5.3).
 *
 * PENTING (Keamanan Transaksi):
 * Apabila dipanggil di dalam `prisma.$transaction` (`tx` diberikan), panggilan HTTP
 * `kirimWebPushBidan()` otomatis DITUNDA agar tidak menahan lock database dan tidak
 * mengirim notifikasi palsu saat transaksi di-rollback. Caller transaksi wajib memanggil
 * `dispatchWebPushBidan()` setelah transaksi commit berhasil.
 */
export async function kirimNotifikasiBidan(
  isiNotifikasi: string,
  tx?: Prisma.TransactionClient,
  options?: { title?: string; url?: string; deferPush?: boolean },
): Promise<void> {
  const db = tx ?? prisma;

  const bidanAccount = await db.akun_modul.findUnique({
    where: { nama_modul: "Bidan" },
    select: { id: true },
  });

  if (!bidanAccount) {
    console.warn("Akun modul Bidan tidak ditemukan saat mengirim notifikasi.");
    return;
  }

  await db.notifikasi.create({
    data: {
      isi_notifikasi: isiNotifikasi,
      akun_modul_id: bidanAccount.id,
      status_baca: false,
    },
  });

  // Jangan pernah melakukan HTTP call keluar di dalam transaksi DB!
  if (tx || options?.deferPush) {
    return;
  }

  await dispatchWebPushBidan(isiNotifikasi, options);
}

/**
 * Mengirim Web Push Notification setelah mutasi/transaksi DB berhasil commit.
 */
export async function dispatchWebPushBidan(
  isiNotifikasi: string,
  options?: { title?: string; url?: string },
): Promise<void> {
  try {
    await kirimWebPushBidan({
      title: options?.title || "Notifikasi Posyandu Sida Mukti",
      body: isiNotifikasi,
      url: options?.url || "/bidan/dashboard",
    });
  } catch (pushErr) {
    console.error("Gagal mengirim web push notification:", pushErr);
  }
}
