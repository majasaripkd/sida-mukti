import { NextResponse } from "next/server";

import {
  getGlobalAudioMasterState,
  getGlobalTvAudioState,
  setGlobalAudioMasterState,
  setGlobalTvAudioState,
} from "@/server/queue";
import { requireAllowedModules } from "../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

const AUDIO_ALLOWED_MODULES = [
  "Bidan",
  "Meja Pendaftaran",
  "Meja Kluster 2",
  "Meja Kluster 3",
] as const;

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET() {
  const authorization = await requireAllowedModules(AUDIO_ALLOWED_MODULES);

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const [enabled, isTvAudioEnabled] = await Promise.all([
      getGlobalAudioMasterState(),
      getGlobalTvAudioState(),
    ]);

    return NextResponse.json(
      {
        enabled,
        isAudioMasterEnabled: enabled,
        isTvAudioEnabled,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[GET /api/queue/audio-master-switch] Error:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara saat memuat status audio." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

export async function POST(request: Request) {
  const authorization = await requireAllowedModules(AUDIO_ALLOWED_MODULES);

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Format request body tidak valid" },
      { status: 400 },
    );
  }

  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return NextResponse.json(
      { error: "Format request body wajib berupa objek JSON" },
      { status: 400 },
    );
  }

  const body = rawBody as Record<string, unknown>;
  const hasEnabled = Object.prototype.hasOwnProperty.call(body, "enabled") && body.enabled !== undefined;
  const hasMaster =
    Object.prototype.hasOwnProperty.call(body, "isAudioMasterEnabled") &&
    body.isAudioMasterEnabled !== undefined;
  const hasTv =
    Object.prototype.hasOwnProperty.call(body, "isTvAudioEnabled") &&
    body.isTvAudioEnabled !== undefined;

  if (hasEnabled && typeof body.enabled !== "boolean") {
    return NextResponse.json(
      { error: "Parameter 'enabled' wajib berupa boolean" },
      { status: 400 },
    );
  }

  if (hasMaster && typeof body.isAudioMasterEnabled !== "boolean") {
    return NextResponse.json(
      { error: "Parameter 'isAudioMasterEnabled' wajib berupa boolean" },
      { status: 400 },
    );
  }

  if (hasTv && typeof body.isTvAudioEnabled !== "boolean") {
    return NextResponse.json(
      { error: "Parameter 'isTvAudioEnabled' wajib berupa boolean" },
      { status: 400 },
    );
  }

  if (
    hasEnabled &&
    hasMaster &&
    body.enabled !== body.isAudioMasterEnabled
  ) {
    return NextResponse.json(
      { error: "Parameter 'enabled' dan 'isAudioMasterEnabled' tidak konsisten" },
      { status: 400 },
    );
  }

  const masterCandidate = hasEnabled
    ? (body.enabled as boolean)
    : hasMaster
      ? (body.isAudioMasterEnabled as boolean)
      : null;
  const tvCandidate = hasTv ? (body.isTvAudioEnabled as boolean) : null;

  if (masterCandidate === null && tvCandidate === null) {
    return NextResponse.json(
      {
        error:
          "Minimal satu parameter ('enabled', 'isAudioMasterEnabled', atau 'isTvAudioEnabled') wajib berupa boolean",
      },
      { status: 400 },
    );
  }

  try {
    if (masterCandidate !== null) {
      await setGlobalAudioMasterState(masterCandidate);
    }

    if (tvCandidate !== null) {
      await setGlobalTvAudioState(tvCandidate);
    }

    const [resultMaster, resultTv] = await Promise.all([
      getGlobalAudioMasterState(),
      getGlobalTvAudioState(),
    ]);

    return NextResponse.json(
      {
        success: true,
        enabled: resultMaster,
        isAudioMasterEnabled: resultMaster,
        isTvAudioEnabled: resultTv,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[POST /api/queue/audio-master-switch] Error:", error);
    return NextResponse.json(
      { error: "Terjadi gangguan sementara saat menyimpan status audio." },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}

