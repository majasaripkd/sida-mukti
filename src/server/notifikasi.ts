import "server-only";

import prisma from "@/lib/prisma";
import type { Prisma } from "@prisma/client";
import { kirimWebPushBidan } from "@/server/push-notification";

/**
 * Mengirim notifikasi yang dirutekan secara spesifik dan eksklusif
 * kepada akun/modul Bidan (_Spesifik/Bidan_Dashboard.md §2.3.3 & _Global/02.md §5.3).
 *
 * Mendukung Prisma transaction client (tx) agar tersimpan secara atomic
 * bersama mutasi bisnis warga.
 * Sekaligus mengirim Web Push Notification ke perangkat fisik Bidan.
 */
export async function kirimNotifikasiBidan(
  isiNotifikasi: string,
  tx?: Prisma.TransactionClient,
  options?: { title?: string; url?: string },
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

  // Kirim Web Push Notification secara langsung ke perangkat terdaftar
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

