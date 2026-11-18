import { NextRequest, NextResponse } from "next/server";
import crypto from "node:crypto";
import {
  fallbackAntreanHarian,
  recoverAntreanHarian,
  resetAntreanHarian,
  cleanupJadwalPosyandu,
  cleanupLogAktivitas,
  cleanupArsipPenugasan,
} from "@/server/cron";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Validasi token rahasia cron (CRON_SECRET)
 * Memeriksa header 'Authorization: Bearer <token>' atau 'x-cron-secret: <token>'.
 * Menolak seluruh akses publik yang tidak memiliki token rahasia valid (401 Unauthorized).
 */
function isCronAuthorized(request: NextRequest): boolean {
  const cronSecret = process.env.CRON_SECRET;
  if (!cronSecret) {
    return false;
  }

  const authHeader = request.headers.get("authorization");
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.slice(7).trim();
    if (timingSafeEqualStr(token, cronSecret)) {
      return true;
    }
  }

  const xCronSecret = request.headers.get("x-cron-secret");
  if (xCronSecret && timingSafeEqualStr(xCronSecret.trim(), cronSecret)) {
    return true;
  }

  return false;
}

/**
 * Metadata penanda waktu operasional Asia/Jakarta (WIB / UTC+7)
 */
function getWibExecutionMetadata() {
  const now = new Date();
  const wibTime = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    dateStyle: "full",
    timeStyle: "long",
  }).format(now);

  return {
    waktuEksekusiWIB: wibTime,
    zonaWaktu: "Asia/Jakarta (WIB / UTC+7)",
  };
}

export async function GET(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json(
      {
        success: false,
        message: "Akses ditolak: Token otentikasi cron (CRON_SECRET) tidak valid atau tidak disertakan.",
      },
      { status: 401 },
    );
  }

  try {
    const actionParam = request.nextUrl.searchParams.get("action")?.toLowerCase();

    // Deteksi jam WIB (Asia/Jakarta) saat ini jika parameter query tidak disertakan
    const hourFormatter = new Intl.DateTimeFormat("en-US", {
      timeZone: "Asia/Jakarta",
      hour: "numeric",
      hourCycle: "h23",
    });
    const currentHourWib = parseInt(hourFormatter.format(new Date()), 10);

    let resetResult = null;
    let fallbackResult = null;

    // Evaluasi aksi berdasarkan query param atau jam WIB
    const shouldReset =
      actionParam === "reset" ||
      actionParam === "00.00" ||
      actionParam === "all" ||
      (!actionParam && (currentHourWib === 0 || currentHourWib === 23));

    const shouldFallback =
      actionParam === "fallback" ||
      actionParam === "02.00" ||
      actionParam === "all" ||
      (!actionParam && (currentHourWib === 2 || currentHourWib === 1 || currentHourWib === 3));

    if (shouldReset) {
      resetResult = await resetAntreanHarian();
    }

    if (shouldFallback) {
      fallbackResult = await fallbackAntreanHarian();
    }

    // Selalu jalankan pemulihan antrean terlewat serta pembersihan jadwal kedaluwarsa, log aktivitas, dan arsip penugasan
    const recovery = await recoverAntreanHarian();
    const jadwalCleanup = await cleanupJadwalPosyandu();
    const logCleanup = await cleanupLogAktivitas();
    const arsipCleanup = await cleanupArsipPenugasan();

    const executedAction =
      actionParam ||
      (shouldReset ? "reset-00.00" : shouldFallback ? "fallback-02.00" : "scheduled-cleanup");

    return NextResponse.json({
      success: true,
      action: executedAction,
      ...getWibExecutionMetadata(),
      result: {
        reset: resetResult,
        fallback: fallbackResult,
        recovery,
        jadwalCleanup,
        logCleanup,
        arsipCleanup,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Gagal mengeksekusi pembersihan terjadwal.",
      },
      { status: 500 },
    );
  }
}

export async function POST(request: NextRequest) {
  if (!isCronAuthorized(request)) {
    return NextResponse.json(
      {
        success: false,
        message: "Akses ditolak: Token otentikasi cron (CRON_SECRET) tidak valid atau tidak disertakan.",
      },
      { status: 401 },
    );
  }

  try {
    const body = await request.json().catch(() => ({}));
    const action = body.action || "all";

    let result: Record<string, unknown> = {};

    if (action === "reset" || action === "00.00") {
      result = await resetAntreanHarian();
    } else if (action === "fallback" || action === "02.00") {
      result = await fallbackAntreanHarian();
    } else if (action === "recovery") {
      result = await recoverAntreanHarian();
    } else {
      // Default: Jalankan reset harian, fallback, dan recovery secara idempoten
      const resetResult = await resetAntreanHarian();
      const fallbackResult = await fallbackAntreanHarian();
      const recoveryResult = await recoverAntreanHarian();
      const jadwalCleanup = await cleanupJadwalPosyandu();
      const logCleanup = await cleanupLogAktivitas();
      const arsipCleanup = await cleanupArsipPenugasan();
      result = {
        reset: resetResult,
        fallback: fallbackResult,
        recovery: recoveryResult,
        jadwalCleanup,
        logCleanup,
        arsipCleanup,
      };
    }

    return NextResponse.json({
      success: true,
      action,
      ...getWibExecutionMetadata(),
      result,
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        message: error instanceof Error ? error.message : "Gagal mengeksekusi reset antrean.",
      },
      { status: 500 },
    );
  }
}
