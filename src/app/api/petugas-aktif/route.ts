import { NextResponse } from "next/server";
import { z } from "zod";
import { status_keaktifan_kader } from "@prisma/client";

import prisma from "@/lib/prisma";
import { requireAuthenticatedModule } from "@/app/api/_authorization";
import { recordLogAktivitas } from "@/server/log-aktivitas";
import {
  clearPetugasAktifCookie,
  getPetugasAktifOptions,
  getTodayWibDateString,
  isPetugasDeskModule,
  setPetugasAktifCookie,
  verifyAndResolvePetugasAktif,
} from "@/server/petugas-aktif";

export const dynamic = "force-dynamic";
export const revalidate = 0;

const pilihPetugasSchema = z.object({
  kaderId: z.number().int().positive("ID kader tidak valid."),
});

export async function GET() {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  if (!isPetugasDeskModule(authorization.module)) {
    return NextResponse.json(
      {
        code: "FORBIDDEN",
        message: "Pemilihan kader bertugas per shift hanya berlaku untuk meja pelayanan.",
      },
      { status: 403 },
    );
  }

  try {
    const data = await getPetugasAktifOptions(authorization.module);
    return NextResponse.json(data, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("[GET /api/petugas-aktif] Error:", error);
    return NextResponse.json(
      { message: "Gagal memuat daftar kader bertugas." },
      { status: 500 },
    );
  }
}

export async function POST(request: Request) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  if (!isPetugasDeskModule(authorization.module)) {
    return NextResponse.json(
      {
        code: "FORBIDDEN",
        message: "Pemilihan kader bertugas per shift hanya berlaku untuk meja pelayanan.",
      },
      { status: 403 },
    );
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = pilihPetugasSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: parsed.error.errors[0]?.message ?? "Pilihan kader tidak valid." },
      { status: 400 },
    );
  }

  try {
    const kader = await prisma.kader.findUnique({
      where: { id: parsed.data.kaderId },
      select: {
        id: true,
        nama_kader: true,
        kategori_kader: true,
        rt_rw: true,
        status_keaktifan_kader: true,
      },
    });

    if (!kader || kader.status_keaktifan_kader !== status_keaktifan_kader.AKTIF) {
      return NextResponse.json(
        { message: "Kader tidak ditemukan atau sudah tidak berstatus Aktif." },
        { status: 400 },
      );
    }

    const namaKader = kader.nama_kader.trim().slice(0, 100);
    const previous = await verifyAndResolvePetugasAktif(authorization.module);

    const payload = {
      module: authorization.module,
      kaderId: kader.id,
      namaSnapshot: namaKader,
      tanggalWib: getTodayWibDateString(),
      dipilihPada: new Date().toISOString(),
    };

    await setPetugasAktifCookie(payload);

    if (!previous) {
      await recordLogAktivitas({
        kategori_aktivitas: "Autentikasi",
        jenis_ikon_status: "Info",
        nama_aktor_snapshot: namaKader,
        jabatan_aktor_snapshot: authorization.module,
        deskripsi_aktivitas: `Mulai bertugas (konfirmasi petugas shift) di modul ${authorization.module}`,
      });
    } else if (previous.kaderId !== kader.id) {
      await recordLogAktivitas({
        kategori_aktivitas: "Autentikasi",
        jenis_ikon_status: "Info",
        nama_aktor_snapshot: namaKader,
        jabatan_aktor_snapshot: authorization.module,
        deskripsi_aktivitas: `Ganti petugas shift di modul ${authorization.module} (dari ${previous.namaSnapshot} ke ${namaKader})`,
      });
    }

    return NextResponse.json(
      {
        success: true,
        petugasAktif: {
          ...payload,
          kategoriKader: kader.kategori_kader,
          rtRw: kader.rt_rw,
        },
      },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[POST /api/petugas-aktif] Error:", error);
    return NextResponse.json(
      { message: "Gagal menetapkan kader yang bertugas." },
      { status: 500 },
    );
  }
}

export async function DELETE() {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  if (!isPetugasDeskModule(authorization.module)) {
    return NextResponse.json(
      {
        code: "FORBIDDEN",
        message: "Akses ditolak.",
      },
      { status: 403 },
    );
  }

  try {
    await clearPetugasAktifCookie();
    return NextResponse.json(
      { success: true },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (error) {
    console.error("[DELETE /api/petugas-aktif] Error:", error);
    return NextResponse.json(
      { message: "Gagal menghapus sesi petugas aktif." },
      { status: 500 },
    );
  }
}
