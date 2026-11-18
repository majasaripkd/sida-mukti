import "server-only";

import { NextResponse } from "next/server";

import { auth } from "@/lib/auth";

export async function requireAuthenticatedModule(): Promise<
  { module: string } | NextResponse
> {
  const session = await auth();

  if (!session?.user?.module) {
    return NextResponse.json({ code: "UNAUTHENTICATED" }, { status: 401 });
  }

  return { module: session.user.module };
}

export async function requireBidanModule(): Promise<
  { module: "Bidan" } | NextResponse
> {
  const result = await requireAuthenticatedModule();

  if (result instanceof NextResponse) {
    return result;
  }

  if (result.module !== "Bidan") {
    return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
  }

  return { module: "Bidan" };
}

export async function requireClusterDesk(
  category: "KLUSTER_2" | "KLUSTER_3",
): Promise<{ module: "Meja Kluster 2" | "Meja Kluster 3" } | NextResponse> {
  const result = await requireAuthenticatedModule();

  if (result instanceof NextResponse) {
    return result;
  }

  const expectedModule = category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
  if (result.module !== expectedModule) {
    return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
  }

  return { module: expectedModule };
}
export async function requireRegistrationDesk(): Promise<
  { module: "Meja Pendaftaran" } | NextResponse
> {
  const result = await requireAuthenticatedModule();

  if (result instanceof NextResponse) {
    return result;
  }

  if (result.module !== "Meja Pendaftaran") {
    return NextResponse.json({ code: "FORBIDDEN" }, { status: 403 });
  }

  return { module: "Meja Pendaftaran" };
}
