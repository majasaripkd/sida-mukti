import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { buatSnapshotBatch } from "@/server/snapshot";
import { buildRwSnapshotFilter } from "@/server/laporan";
import {
  requireAllowedModules,
  requireBidanModule,
} from "@/app/api/_authorization";
import { isPlainObject, parseStrictPositiveInt } from "@/lib/security";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * GET /api/v1/laporan/snapshot
 *
 * Memeriksa ketersediaan snapshot sasaran bulanan untuk periode tertentu.
 * Digunakan oleh antarmuka Laporan untuk mendeteksi apakah suatu bulan
 * lampau sudah memiliki data snapshot atau belum.
 */
export async function GET(request: NextRequest) {
  const authorization = await requireAllowedModules([
    "Bidan",
    "Meja Kluster 2",
    "Meja Kluster 3",
  ]);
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

    const bulan = parseStrictPositiveInt(bulanRaw, 12);
    const tahun = parseStrictPositiveInt(tahunRaw, 2100);

    if (bulan === null) {
      return NextResponse.json(
        { error: "Parameter 'bulan' harus berupa angka 1–12." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (tahun === null || tahun < 2000) {
      return NextResponse.json(
        { error: "Parameter 'tahun' harus berupa angka 2000–2100." },
        { status: 400, headers: NO_STORE_HEADERS },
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

    return NextResponse.json(
      {
        tersedia: count > 0,
        count,
        bulan,
        tahun,
        rw: rwRaw,
        ...(rtRaw ? { rt: rtRaw } : {}),
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error: unknown) {
    console.error("[GET /api/v1/laporan/snapshot] Error:", error);
    return NextResponse.json(
      {
        error: "Gagal memeriksa status snapshot periode.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

/**
 * POST /api/v1/laporan/snapshot
 *
 * Memicu pembentukan snapshot sasaran mandiri (backfill) untuk periode
 * bulan dan tahun tertentu secara aman dan atomik. Khusus modul Bidan.
 */
export async function POST(request: NextRequest) {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) return authorization;

  try {
    const rawBody = await request.json().catch(() => null);
    if (!isPlainObject(rawBody)) {
      return NextResponse.json(
        { error: "Format permintaan wajib berupa objek JSON." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const bulan = parseStrictPositiveInt(rawBody.bulan, 12);
    const tahun = parseStrictPositiveInt(rawBody.tahun, 2100);

    if (bulan === null) {
      return NextResponse.json(
        { error: "Parameter 'bulan' harus berupa angka 1–12." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    if (tahun === null || tahun < 2000) {
      return NextResponse.json(
        { error: "Parameter 'tahun' harus berupa angka 2000–2100." },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    const count = await buatSnapshotBatch(undefined, bulan, tahun);

    return NextResponse.json(
      {
        success: true,
        count,
        bulan,
        tahun,
        message: `Snapshot periode ${bulan}/${tahun} berhasil dibentuk (${count} data baru).`,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error: unknown) {
    console.error("[POST /api/v1/laporan/snapshot] Error:", error);
    return NextResponse.json(
      {
        error: "Gagal membentuk snapshot periode.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
