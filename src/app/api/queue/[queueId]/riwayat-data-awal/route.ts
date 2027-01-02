import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";

import { riwayatDataAwalPatchSchema } from "@/lib/validations/riwayat-data-awal";
import {
  PetugasAktifRequiredError,
  requirePetugasAktifForWrite,
} from "@/server/petugas-aktif";
import {
  RiwayatDataAwalConflictError,
  RiwayatDataAwalForbiddenError,
  updateRiwayatDataAwalByQueue,
} from "@/server/riwayat-data-awal";

import { requireAllowedModules } from "../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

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
  const parsed = riwayatDataAwalPatchSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        message: firstIssue?.message || "Data riwayat atau data awal tidak valid.",
      },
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
    const petugas = await requirePetugasAktifForWrite(authorization.module);
    const { queueId } = await context.params;
    const result = await updateRiwayatDataAwalByQueue({
      queueId,
      payload: parsed.data,
      petugas: {
        kaderId: petugas.kaderId,
        namaSnapshot: petugas.namaSnapshot,
      },
      modul: authorization.module,
    });

    return NextResponse.json(
      {
        success: true,
        ...result,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof RiwayatDataAwalForbiddenError) {
      return NextResponse.json(
        { message: error.message },
        { status: 403, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof RiwayatDataAwalConflictError) {
      return NextResponse.json(
        { message: error.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          message: error.issues[0]?.message || "Validasi data gagal.",
        },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }

    console.error(
      "[PATCH /api/queue/[queueId]/riwayat-data-awal] Gagal memperbarui riwayat/data awal:",
      error,
    );
    return NextResponse.json(
      {
        message:
          "Terjadi gangguan sementara saat menyimpan perubahan riwayat atau data awal. Silakan coba beberapa saat lagi.",
      },
      { status: 500, headers: NO_STORE_HEADERS },
    );
  }
}
