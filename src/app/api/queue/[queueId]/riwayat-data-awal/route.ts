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

import { requireClusterDesk } from "../../../_authorization";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ queueId: string }> },
) {
  const body: unknown = await request.json().catch(() => null);
  const parsed = riwayatDataAwalPatchSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    return NextResponse.json(
      {
        message: firstIssue?.message || "Data riwayat atau data awal tidak valid.",
        errors: parsed.error.flatten(),
      },
      { status: 400 },
    );
  }

  const authorization = await requireClusterDesk(parsed.data.category);
  if (authorization instanceof NextResponse) return authorization;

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

    return NextResponse.json({
      success: true,
      ...result,
    });
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: 409 },
      );
    }
    if (error instanceof RiwayatDataAwalForbiddenError) {
      return NextResponse.json({ message: error.message }, { status: 403 });
    }
    if (error instanceof RiwayatDataAwalConflictError) {
      return NextResponse.json({ message: error.message }, { status: 409 });
    }
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          message: "Validasi data gagal.",
          errors: error.flatten(),
        },
        { status: 400 },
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
      { status: 500 },
    );
  }
}
