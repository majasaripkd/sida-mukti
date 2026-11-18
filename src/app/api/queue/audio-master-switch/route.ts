import { NextResponse } from "next/server";

import { getGlobalAudioMasterState, setGlobalAudioMasterState } from "@/server/queue";
import { requireAuthenticatedModule } from "../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET() {
  const authorization = await requireAuthenticatedModule();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const enabled = await getGlobalAudioMasterState();

  return NextResponse.json(
    {
      enabled,
      isAudioMasterEnabled: enabled,
    },
    {
      headers: { "Cache-Control": "no-store, max-age=0" },
    },
  );
}

export async function POST(request: Request) {
  const authorization = await requireAuthenticatedModule();

  if (authorization instanceof NextResponse) {
    return authorization;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Format request body tidak valid" },
      { status: 400 },
    );
  }

  const candidate =
    typeof body?.enabled === "boolean"
      ? body.enabled
      : typeof body?.isAudioMasterEnabled === "boolean"
        ? body.isAudioMasterEnabled
        : null;

  if (candidate === null) {
    return NextResponse.json(
      { error: "Parameter 'enabled' atau 'isAudioMasterEnabled' wajib berupa boolean" },
      { status: 400 },
    );
  }

  const result = await setGlobalAudioMasterState(candidate);

  return NextResponse.json(
    {
      success: true,
      enabled: result,
      isAudioMasterEnabled: result,
    },
    {
      headers: { "Cache-Control": "no-store, max-age=0" },
    },
  );
}

