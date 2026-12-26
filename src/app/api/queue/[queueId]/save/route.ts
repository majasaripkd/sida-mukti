import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";

import { simpanHasilSkriningK2, simpanHasilSkriningK3 } from "@/server/skrining";
import { SplitPayloadK2Input, SplitPayloadK3Input } from "@/lib/validations/skrining";
import {
  PetugasAktifRequiredError,
  requirePetugasAktifForWrite,
} from "@/server/petugas-aktif";

import { requireClusterDesk } from "../../../_authorization";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ queueId: string }> },
) {
  const body: unknown = await request.json().catch(() => null);
  const data = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  if (!data) {
    return NextResponse.json({ message: "Data tidak boleh kosong." }, { status: 400 });
  }
  const category = data.category;

  if (category !== "KLUSTER_2" && category !== "KLUSTER_3") {
    return NextResponse.json({ message: "Kategori meja tidak valid." }, { status: 400 });
  }

  const authorization = await requireClusterDesk(category);
  if (authorization instanceof NextResponse) return authorization;

  try {
    const { queueId } = await context.params;
    const deskModule = category === "KLUSTER_2" ? "Meja Kluster 2" : "Meja Kluster 3";
    const petugas = await requirePetugasAktifForWrite(deskModule);

    if (category === "KLUSTER_2") {
      const payload = data.payload as SplitPayloadK2Input;
      const skipAnnualFollowUp = Boolean(data.skipAnnualFollowUp);
      const isLastAnnualForm = Boolean(data.isLastAnnualForm);
      const skippedAnnualForms = Array.isArray(data.skippedAnnualForms)
        ? (data.skippedAnnualForms as string[])
        : undefined;

      const result = await simpanHasilSkriningK2(payload, {
        queueId,
        skipAnnualFollowUp,
        isLastAnnualForm,
        skippedAnnualForms,
        pencatatKaderId: petugas.kaderId,
        pencatatNamaSnapshot: petugas.namaSnapshot,
      });

      return NextResponse.json({
        success: true,
        ...result,
      });
    }

    if (category === "KLUSTER_3") {
      const payload = data.payload as SplitPayloadK3Input;
      const skipAnnualFollowUp = Boolean(data.skipAnnualFollowUp);
      const isLastAnnualForm = Boolean(data.isLastAnnualForm);
      const skippedAnnualForms = Array.isArray(data.skippedAnnualForms)
        ? (data.skippedAnnualForms as string[])
        : undefined;

      const result = await simpanHasilSkriningK3(payload, {
        queueId,
        skipAnnualFollowUp,
        isLastAnnualForm,
        skippedAnnualForms,
        pencatatKaderId: petugas.kaderId,
        pencatatNamaSnapshot: petugas.namaSnapshot,
      });

      return NextResponse.json({
        success: true,
        ...result,
      });
    }

    return NextResponse.json({ message: "Kategori belum diimplementasikan." }, { status: 501 });
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: 409 },
      );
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
    return NextResponse.json(
      {
        message: error instanceof Error ? error.message : "Gagal menyimpan hasil skrining.",
      },
      { status: 400 },
    );
  }
}
