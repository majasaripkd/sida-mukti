import { NextResponse } from "next/server";

import { confirmQueueReceipt } from "@/server/queue";
import { confirmQueueReceiptSchema } from "@/lib/validations/schema";
import { sanitizeClientErrorMessage } from "@/lib/security";
import {
  PetugasAktifRequiredError,
  requirePetugasAktifForWrite,
} from "@/server/petugas-aktif";

import { requireRegistrationDesk } from "../../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST(
  _: Request,
  context: { params: Promise<{ allocationId: string }> },
) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  const rawParams = await context.params;
  const parsed = confirmQueueReceiptSchema.safeParse(rawParams);
  if (!parsed.success || !parsed.data.allocationId) {
    return NextResponse.json(
      { message: "Parameter antrean tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const petugas = await requirePetugasAktifForWrite("Meja Pendaftaran");
    return NextResponse.json(
      await confirmQueueReceipt(parsed.data.allocationId, {
        kaderId: petugas.kaderId,
        namaSnapshot: petugas.namaSnapshot,
      }),
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    if (error instanceof PetugasAktifRequiredError) {
      return NextResponse.json(
        { code: error.code, message: error.message },
        { status: 409, headers: NO_STORE_HEADERS },
      );
    }
    console.error("[POST /api/queue/registration/[allocationId]/confirm] Error:", error);
    return NextResponse.json(
      {
        message: sanitizeClientErrorMessage(
          error,
          "Antrean tidak dapat dikonfirmasi.",
        ),
      },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }
}
