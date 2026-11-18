import { NextRequest, NextResponse } from "next/server";

import { allocateQueueReceipt } from "@/server/queue";
import { allocateQueueReceiptSchema } from "@/lib/validations/schema";

import { requireRegistrationDesk } from "../../../_authorization";

export async function POST(request: NextRequest) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  const body: unknown = await request.json().catch(() => null);
  const parsed = allocateQueueReceiptSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ message: "Payload pendaftaran tidak valid." }, { status: 400 });
  }

  try {
    return NextResponse.json(
      await allocateQueueReceipt({ ...parsed.data, preventDuplicate: true }),
    );
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Nomor antrean tidak dapat dialokasikan." },
      { status: 409 },
    );
  }
}