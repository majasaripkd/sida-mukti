import "server-only";

import { NextResponse } from "next/server";

import type { ModuleName } from "@/lib/auth.config";
import { verifyActiveSession } from "@/server/auth-guard";

export async function requireAuthenticatedModule(): Promise<
  { id: number; email: string; module: ModuleName; name: string } | NextResponse
> {
  const activeSession = await verifyActiveSession();

  if (!activeSession) {
    return NextResponse.json(
      { code: "UNAUTHENTICATED" },
      {
        status: 401,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }

  return {
    id: activeSession.id,
    email: activeSession.email,
    module: activeSession.module,
    name: activeSession.name,
  };
}

export async function requireAllowedModules(
  allowedModules: readonly ModuleName[],
): Promise<
  { id: number; email: string; module: ModuleName; name: string } | NextResponse
> {
  const result = await requireAuthenticatedModule();

  if (result instanceof NextResponse) {
    return result;
  }

  if (!allowedModules.includes(result.module)) {
    return NextResponse.json(
      { code: "FORBIDDEN" },
      {
        status: 403,
        headers: { "Cache-Control": "no-store, max-age=0" },
      },
    );
  }

  return result;
}

export async function requireBidanModule(): Promise<
  { id: number; email: string; module: "Bidan"; name: string } | NextResponse
> {
  const result = await requireAllowedModules(["Bidan"]);

  if (result instanceof NextResponse) {
    return result;
  }

  return {
    id: result.id,
    email: result.email,
    module: "Bidan",
    name: result.name,
  };
}

export async function requireClusterDesk(
  category: "KLUSTER_2" | "KLUSTER_3",
): Promise<
  | { id: number; email: string; module: "Meja Kluster 2" | "Meja Kluster 3"; name: string }
  | NextResponse
> {
  const expectedModule =
    category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
  const result = await requireAllowedModules([expectedModule]);

  if (result instanceof NextResponse) {
    return result;
  }

  return {
    id: result.id,
    email: result.email,
    module: expectedModule,
    name: result.name,
  };
}

export async function requireRegistrationDesk(): Promise<
  | { id: number; email: string; module: "Meja Pendaftaran"; name: string }
  | NextResponse
> {
  const result = await requireAllowedModules(["Meja Pendaftaran"]);

  if (result instanceof NextResponse) {
    return result;
  }

  return {
    id: result.id,
    email: result.email,
    module: "Meja Pendaftaran",
    name: result.name,
  };
}
