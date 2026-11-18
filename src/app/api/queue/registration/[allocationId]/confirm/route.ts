import { NextResponse } from "next/server";

import { confirmQueueReceipt } from "@/server/queue";
import { confirmQueueReceiptSchema } from "@/lib/validations/schema";

import { requireRegistrationDesk } from "../../../../_authorization";

export async function POST(_: Request, context: { params: Promise<{ allocationId: string }> }) {
  const authorization = await requireRegistrationDesk();
  if (authorization instanceof NextResponse) return authorization;

  const rawParams = await context.params;
  const parsed = confirmQueueReceiptSchema.safeParse(rawParams);
  if (!parsed.success || !parsed.data.allocationId) {
    return NextResponse.json({ message: "Parameter antrean tidak valid." }, { status: 400 });
  }

  try {
    return NextResponse.json(await confirmQueueReceipt(parsed.data.allocationId));
  } catch (error) {
    return NextResponse.json(
      { message: error instanceof Error ? error.message : "Antrean tidak dapat dikonfirmasi." },
      { status: 409 },
    );
  }
}