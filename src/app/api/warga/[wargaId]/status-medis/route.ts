import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { requireRegistrationDesk } from "@/app/api/_authorization";
import { parseStrictPositiveInt, sanitizeClientErrorMessage } from "@/lib/security";
import { resolveEligibilityWarga } from "@/server/skrining";
import { updateStatusMedis } from "@/server/warga";
import { STATUS_MEDIS_VALUES } from "@/lib/validations/warga";
import { z } from "@/lib/validations/schema";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const payloadSchema = z.object({
  status_medis: z.enum(STATUS_MEDIS_VALUES).nullable(),
});

export async function PATCH(
  request: Request,
  context: { params: Promise<{ wargaId: string }> },
) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  const { wargaId } = await context.params;
  const id = parseStrictPositiveInt(wargaId);
  if (id === null) {
    return NextResponse.json(
      { code: "INVALID_WARGA_ID" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const body: unknown = await request.json().catch(() => null);
    const payload = payloadSchema.parse(body);
    // Log aktivitas dicatat satu kali secara terpusat di lapisan updateStatusMedis()
    const warga = await updateStatusMedis(id, payload, {
      actorModule: "Meja Pendaftaran",
    });
    const eligibility = resolveEligibilityWarga(warga);

    return NextResponse.json(
      {
        warga: {
          id: warga.id,
          jenis_kelamin: warga.jenis_kelamin,
          sasaran_individu: warga.sasaran_individu,
          status_medis: warga.status_medis,
          usia: warga.usia,
          usia_bulan: warga.usia_bulan,
        },
        eligibility,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof ZodError) {
      return NextResponse.json(
        {
          code: "VALIDATION_ERROR",
          message: error.issues[0]?.message || "Validasi status medis gagal.",
        },
        { status: 422, headers: NO_STORE_HEADERS },
      );
    }

    if (error instanceof Error && error.message.includes("Record to update not found")) {
      return NextResponse.json(
        { code: "WARGA_NOT_FOUND" },
        { status: 404, headers: NO_STORE_HEADERS },
      );
    }

    console.error("[PATCH /api/warga/[wargaId]/status-medis] Error:", error);
    return NextResponse.json(
      {
        code: "STATUS_MEDIS_UPDATE_FAILED",
        message: sanitizeClientErrorMessage(
          error,
          "Status medis tidak dapat diperbarui.",
        ),
      },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
