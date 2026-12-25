import { NextResponse } from "next/server";
import { getBidanDashboardRingkasanSekunder } from "@/server/bidan-dashboard";
import { requireBidanModule } from "../../../_authorization";

export const dynamic = "force-dynamic";
export const revalidate = 0;
export const runtime = "nodejs";

export async function GET() {
  const authorization = await requireBidanModule();
  if (authorization instanceof NextResponse) {
    return authorization;
  }

  try {
    const ringkasan = await getBidanDashboardRingkasanSekunder();
    return NextResponse.json(ringkasan, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (error) {
    console.error("Error generating bidan dashboard secondary summary:", error);
    return NextResponse.json(
      { error: "Internal Server Error" },
      {
        status: 500,
        headers: { "Cache-Control": "no-store, max-age=0" },
      }
    );
  }
}
