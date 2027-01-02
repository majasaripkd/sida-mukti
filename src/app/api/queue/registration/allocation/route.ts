import { NextRequest, NextResponse } from "next/server";

import { allocateQueueReceipt } from "@/server/queue";
import { allocateQueueReceiptSchema } from "@/lib/validations/schema";
import { sanitizeClientErrorMessage } from "@/lib/security";

import { requireRegistrationDesk } from "../../../_authorization";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const ALLOWED_ALLOCATION_MESSAGES = [
  "Warga telah didaftarkan, silahkan daftar warga yang lain",
  "Warga dengan status keaktifan Meninggal tidak dapat didaftarkan ke antrean.",
  "Warga dengan status keaktifan Pindah tidak dapat didaftarkan ke antrean.",
  "Batas maksimum nomor antrean harian (999) telah tercapai untuk kategori pelayanan ini.",
];

export async function POST(request: NextRequest) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  const body: unknown = await request.json().catch(() => null);
  const parsed = allocateQueueReceiptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { message: "Payload pendaftaran tidak valid." },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    return NextResponse.json(
      await allocateQueueReceipt({ ...parsed.data, preventDuplicate: true }),
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    console.error("[POST /api/queue/registration/allocation] Error:", error);
    return NextResponse.json(
      {
        message: sanitizeClientErrorMessage(
          error,
          "Nomor antrean tidak dapat dialokasikan.",
          ALLOWED_ALLOCATION_MESSAGES,
        ),
      },
      { status: 409, headers: NO_STORE_HEADERS },
    );
  }
}
