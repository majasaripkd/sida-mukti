import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { buatSnapshotBatch } from "@/server/snapshot";
import { buildRwSnapshotFilter } from "@/server/laporan";
import { requireAuthenticatedModule } from "@/app/api/_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

/**
 * GET /api/v1/laporan/snapshot
 *
 * Memeriksa ketersediaan snapshot sasaran bulanan untuk periode tertentu.
 * Digunakan oleh antarmuka Laporan untuk mendeteksi apakah suatu bulan
 * lampau sudah memiliki data snapshot atau belum.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const searchParams =
      request.nextUrl?.searchParams ??
      new URL(request.url, "http://localhost:3000").searchParams;
    const bulanRaw = searchParams.get("bulan");
    const tahunRaw = searchParams.get("tahun");
    const rwRaw = searchParams.get("rw") || "SEMUA";
    const rtRaw = searchParams.get("rt")?.trim() || undefined;

    if (!bulanRaw || !tahunRaw) {
      return NextResponse.json(
        { error: "Parameter 'bulan' dan 'tahun' wajib disertakan." },
        { status: 400 },
      );
    }

    const bulan = parseInt(bulanRaw, 10);
    const tahun = parseInt(tahunRaw, 10);

    if (isNaN(bulan) || bulan < 1 || bulan > 12) {
      return NextResponse.json(
        { error: "Parameter 'bulan' harus berupa angka 1–12." },
        { status: 400 },
      );
    }

    if (isNaN(tahun) || tahun < 2000 || tahun > 2100) {
      return NextResponse.json(
        { error: "Parameter 'tahun' harus berupa angka 2000–2100." },
        { status: 400 },
      );
    }

    const bulanTahun = new Date(Date.UTC(tahun, bulan - 1, 1));
    const rwFilterCondition = buildRwSnapshotFilter(rwRaw, rtRaw);

    const count = await prisma.snapshot_sasaran_bulanan.count({
      where: {
        bulan_tahun: bulanTahun,
        ...rwFilterCondition,
      },
    });

    return NextResponse.json({
      tersedia: count > 0,
      count,
      bulan,
      tahun,
      rw: rwRaw,
      ...(rtRaw ? { rt: rtRaw } : {}),
    });
  } catch (error: unknown) {
    console.error("[GET /api/v1/laporan/snapshot] Error:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        error: "Gagal memeriksa status snapshot periode.",
        message: errorMessage,
      },
      { status: 500 },
    );
  }
}

/**
 * POST /api/v1/laporan/snapshot
 *
 * Memicu pembentukan snapshot sasaran mandiri (backfill) untuk periode
 * bulan dan tahun tertentu secara aman dan atomik.
 */
export async function POST(request: NextRequest) {
  const authorization = await requireAuthenticatedModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const body = await request.json().catch(() => ({}));
    const { bulan: bulanRaw, tahun: tahunRaw } = body;

    const bulan = parseInt(String(bulanRaw), 10);
    const tahun = parseInt(String(tahunRaw), 10);

    if (isNaN(bulan) || bulan < 1 || bulan > 12) {
      return NextResponse.json(
        { error: "Parameter 'bulan' harus berupa angka 1–12." },
        { status: 400 },
      );
    }

    if (isNaN(tahun) || tahun < 2000 || tahun > 2100) {
      return NextResponse.json(
        { error: "Parameter 'tahun' harus berupa angka 2000–2100." },
        { status: 400 },
      );
    }

    const count = await buatSnapshotBatch(undefined, bulan, tahun);

    return NextResponse.json({
      success: true,
      count,
      bulan,
      tahun,
      message: `Snapshot periode ${bulan}/${tahun} berhasil dibentuk (${count} data baru).`,
    });
  } catch (error: unknown) {
    console.error("[POST /api/v1/laporan/snapshot] Error:", error);
    const errorMessage = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      {
        error: "Gagal membentuk snapshot periode.",
        message: errorMessage,
      },
      { status: 500 },
    );
  }
}
