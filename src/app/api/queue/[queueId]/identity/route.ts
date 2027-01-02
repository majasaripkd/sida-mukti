import { Prisma, status_antrean } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import prisma from "@/lib/prisma";
import { getOperationalDate } from "@/server/queue";

import { requireAllowedModules } from "../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const optionalIdentitySchema = z
  .object({
    category: z.enum(["KLUSTER_2", "KLUSTER_3"]),
    namaAyah: z.string().trim().min(1).max(100).optional(),
    namaIbu: z.string().trim().min(1).max(100).optional(),
    namaPasangan: z.string().trim().min(1).max(100).optional(),
    noHp: z.string().regex(/^[0-9]+$/).max(15).optional(),
  })
  .strict();

const PESAN_SESI_ANTREAN_BERAKHIR =
  "Perubahan data pelengkap identitas tidak dapat disimpan karena sesi antrean sudah selesai atau berganti hari. Silakan kembali ke Dashboard untuk memeriksa antrean aktif hari ini.";

const PESAN_DATA_PELENGKAP_SUDAH_TERISI =
  "Hanya data pelengkap yang masih kosong yang dapat diisi dari form skrining.";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ queueId: string }> },
) {
  const authorization = await requireAllowedModules([
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
  if (authorization instanceof NextResponse) return authorization;

  const body: unknown = await request.json().catch(() => null);
  const parsed = optionalIdentitySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: "Data pelengkap identitas tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const expectedModule =
    parsed.data.category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
  if (authorization.module !== expectedModule) {
    return NextResponse.json(
      { code: "FORBIDDEN" },
      { status: 403, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { queueId } = await context.params;
    const identity = await prisma.$transaction(
      async (tx) => {
        const queue = await tx.antrean.findUnique({
          where: { id: queueId },
          include: {
            riwayat_pendaftaran: {
              include: { master_warga: true },
            },
          },
        });
        const isActiveStatus =
          queue?.status === status_antrean.DIPANGGIL ||
          queue?.status === status_antrean.SEDANG_DIPERIKSA;
        if (
          !queue ||
          queue.kategori !== parsed.data.category ||
          queue.tanggal_operasional.getTime() !== getOperationalDate().getTime() ||
          !isActiveStatus ||
          !queue.riwayat_pendaftaran?.master_warga
        ) {
          throw new Error(PESAN_SESI_ANTREAN_BERAKHIR);
        }

        const warga = queue.riwayat_pendaftaran.master_warga;
        const update: Prisma.master_wargaUpdateInput = {};
        if (warga.nama_pasangan === null && parsed.data.namaPasangan !== undefined) {
          update.nama_pasangan = parsed.data.namaPasangan;
        }
        if (warga.nama_ayah === null && parsed.data.namaAyah !== undefined) {
          update.nama_ayah = parsed.data.namaAyah;
        }
        if (warga.nama_ibu === null && parsed.data.namaIbu !== undefined) {
          update.nama_ibu = parsed.data.namaIbu;
        }
        if (warga.no_hp === null && parsed.data.noHp !== undefined) {
          update.no_hp = parsed.data.noHp;
        }
        if (Object.keys(update).length === 0) {
          throw new Error(PESAN_DATA_PELENGKAP_SUDAH_TERISI);
        }

        const saved = await tx.master_warga.update({
          where: { id: warga.id },
          data: update,
          select: {
            nama_ayah: true,
            nama_ibu: true,
            nama_pasangan: true,
            no_hp: true,
          },
        });
        return {
          namaAyah: saved.nama_ayah,
          namaIbu: saved.nama_ibu,
          namaPasangan: saved.nama_pasangan,
          noHp: saved.no_hp,
        };
      },
      {
        maxWait: 15000,
        timeout: 30000,
      },
    );

    return NextResponse.json({ identity }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message === PESAN_SESI_ANTREAN_BERAKHIR ||
        error.message === PESAN_DATA_PELENGKAP_SUDAH_TERISI)
    ) {
      return NextResponse.json(
        { message: error.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }

    console.error(
      "[PATCH /api/queue/[queueId]/identity] Gagal memperbarui data pelengkap:",
      error,
    );
    return NextResponse.json(
      {
        message:
          "Terjadi gangguan sementara saat menyimpan data pelengkap identitas. Silakan coba beberapa saat lagi.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
